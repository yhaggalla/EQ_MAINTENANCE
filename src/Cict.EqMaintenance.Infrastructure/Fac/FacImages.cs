using System.Buffers.Binary;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Runtime.InteropServices;
using System.Runtime.Versioning;
using Cict.EqMaintenance.Application.Abstractions;

namespace Cict.EqMaintenance.Infrastructure.Fac;

/// <summary>A re-encoded FAC photo: full image (long edge at most 1920 px) and a 320 px thumbnail, both JPEG without metadata.</summary>
public sealed record ProcessedPhoto(byte[] Full, int Width, int Height, byte[] Thumb, int ThumbWidth, int ThumbHeight);

/// <summary>FAC photo re-encoding (DATA_CONTRACT s17.8, D-116, D-313). Implementations never keep the original bytes.</summary>
public interface IFacImageProcessor
{
    /// <summary>Re-encodes a validated JPEG or PNG; 422 validation_failed when it cannot be decoded or exceeds the pixel cap.</summary>
    ProcessedPhoto Process(byte[] original);
}

/// <summary>Reads image dimensions from the PNG IHDR or the JPEG SOFn marker without decoding pixels (decompression-bomb guard).</summary>
public static class ImageHeader
{
    public const long MaxPixels = 50_000_000;

    public static (int Width, int Height)? Dimensions(ReadOnlySpan<byte> data)
    {
        if (data.Length >= 24 && data[..8].SequenceEqual(new byte[] { 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A }) && data.Slice(12, 4).SequenceEqual("IHDR"u8))
        {
            var width = BinaryPrimitives.ReadUInt32BigEndian(data.Slice(16, 4));
            var height = BinaryPrimitives.ReadUInt32BigEndian(data.Slice(20, 4));
            return width > int.MaxValue || height > int.MaxValue ? null : ((int)width, (int)height);
        }
        if (data.Length >= 4 && data[0] == 0xFF && data[1] == 0xD8)
        {
            var i = 2;
            while (i + 4 <= data.Length)
            {
                if (data[i] != 0xFF) { i++; continue; }
                var marker = data[i + 1];
                if (marker is 0xD8 or 0x01 or (>= 0xD0 and <= 0xD7) or 0xFF) { i += marker == 0xFF ? 1 : 2; continue; }
                if (marker == 0xD9 || marker == 0xDA) return null; // end or scan start before any frame header
                var len = BinaryPrimitives.ReadUInt16BigEndian(data.Slice(i + 2, 2));
                if (len < 2) return null;
                var sof = marker is >= 0xC0 and <= 0xCF && marker is not (0xC4 or 0xC8 or 0xCC);
                if (sof)
                {
                    if (i + 9 > data.Length) return null;
                    var h = BinaryPrimitives.ReadUInt16BigEndian(data.Slice(i + 5, 2));
                    var w = BinaryPrimitives.ReadUInt16BigEndian(data.Slice(i + 7, 2));
                    return (w, h);
                }
                i += 2 + len;
            }
        }
        return null;
    }

    public static void Check(ReadOnlySpan<byte> data)
    {
        var d = Dimensions(data) ?? throw Undecodable();
        if (d.Width <= 0 || d.Height <= 0) throw Undecodable();
        if ((long)d.Width * d.Height > MaxPixels) throw EqProblemException.Validation("file", "The photo is larger than 50 megapixels.");
    }

    public static EqProblemException Undecodable() => EqProblemException.Validation("file", "The photo could not be read as a JPEG or PNG image.");
}

/// <summary>
/// Windows imaging stack (GDI+ through System.Drawing.Common). Pixels are copied into a new 24-bit bitmap, so no metadata (EXIF, GPS,
/// comments, colour profiles) is carried over; the EXIF orientation is applied first so phone photos stay upright. Transparency is
/// flattened on white. Thread-safe: every call uses its own objects.
/// </summary>
[SupportedOSPlatform("windows")]
public sealed class WindowsFacImageProcessor : IFacImageProcessor
{
    public const int LongEdge = 1920;
    public const int ThumbEdge = 320;

    public ProcessedPhoto Process(byte[] original)
    {
        ImageHeader.Check(original);
        try
        {
            using var input = new MemoryStream(original, writable: false);
            using var image = Image.FromStream(input, useEmbeddedColorManagement: false, validateImageData: true);
            ApplyOrientation(image);
            var (fw, fh) = Fit(image.Width, image.Height, LongEdge);
            var (tw, th) = Fit(image.Width, image.Height, ThumbEdge);
            var full = Encode(image, fw, fh, 85);
            var thumb = Encode(image, tw, th, 80);
            return new ProcessedPhoto(full, fw, fh, thumb, tw, th);
        }
        catch (Exception ex) when (ex is ArgumentException or ExternalException or OutOfMemoryException or InvalidOperationException)
        {
            throw ImageHeader.Undecodable();
        }
    }

    private static void ApplyOrientation(Image image)
    {
        const int OrientationTag = 0x0112;
        if (!image.PropertyIdList.Contains(OrientationTag)) return;
        var value = image.GetPropertyItem(OrientationTag)?.Value;
        if (value is not { Length: >= 2 }) return;
        var flip = BitConverter.ToUInt16(value, 0) switch
        {
            2 => RotateFlipType.RotateNoneFlipX,
            3 => RotateFlipType.Rotate180FlipNone,
            4 => RotateFlipType.Rotate180FlipX,
            5 => RotateFlipType.Rotate90FlipX,
            6 => RotateFlipType.Rotate90FlipNone,
            7 => RotateFlipType.Rotate270FlipX,
            8 => RotateFlipType.Rotate270FlipNone,
            _ => RotateFlipType.RotateNoneFlipNone,
        };
        if (flip != RotateFlipType.RotateNoneFlipNone) image.RotateFlip(flip);
    }

    public static (int W, int H) Fit(int w, int h, int edge)
    {
        if (w <= edge && h <= edge) return (w, h);
        return w >= h ? (edge, Math.Max(1, (int)Math.Round((double)h * edge / w))) : (Math.Max(1, (int)Math.Round((double)w * edge / h)), edge);
    }

    private static byte[] Encode(Image source, int w, int h, long quality)
    {
        using var bitmap = new Bitmap(w, h, PixelFormat.Format24bppRgb);
        using (var g = Graphics.FromImage(bitmap))
        {
            g.Clear(Color.White);
            g.CompositingQuality = CompositingQuality.HighQuality;
            g.InterpolationMode = InterpolationMode.HighQualityBicubic;
            g.PixelOffsetMode = PixelOffsetMode.HighQuality;
            g.SmoothingMode = SmoothingMode.HighQuality;
            using var attributes = new ImageAttributes();
            attributes.SetWrapMode(WrapMode.TileFlipXY); // no dark fringe at the edges
            g.DrawImage(source, new Rectangle(0, 0, w, h), 0, 0, source.Width, source.Height, GraphicsUnit.Pixel, attributes);
        }
        var codec = ImageCodecInfo.GetImageEncoders().First(c => c.FormatID == ImageFormat.Jpeg.Guid);
        using var parameters = new EncoderParameters(1);
        parameters.Param[0] = new EncoderParameter(Encoder.Quality, quality);
        using var output = new MemoryStream();
        bitmap.Save(output, codec, parameters);
        return output.ToArray();
    }
}

/// <summary>Non-Windows hosts have no supported imaging stack in this build: photo uploads answer 503 instead of storing originals.</summary>
public sealed class UnavailableFacImageProcessor : IFacImageProcessor
{
    public ProcessedPhoto Process(byte[] original) =>
        throw new EqProblemException(503, "storage_unavailable", "Photo processing is not available on this server.");
}
