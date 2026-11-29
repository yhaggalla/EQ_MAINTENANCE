import { Children, isValidElement, useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import './searchableSelect.css';

type Option = { value: string; label: string; disabled: boolean; group?: string };
type SelectChange = { target: { value: string }; currentTarget: { value: string } };
type Props = Pick<React.SelectHTMLAttributes<HTMLSelectElement>, 'id' | 'name' | 'className' | 'disabled' | 'required' | 'aria-label' | 'aria-labelledby' | 'aria-describedby' | 'aria-invalid'> & {
  value: string;
  onChange: (event: SelectChange) => void;
  children: ReactNode;
  searchable?: boolean;
};

function text(content: ReactNode): string {
  return Children.toArray(content).map(child => isValidElement<{ children?: ReactNode }>(child) ? text(child.props.children) : String(child)).join('');
}

function optionsOf(children: ReactNode, group?: string, disabled = false): Option[] {
  return Children.toArray(children).flatMap(child => {
    if (!isValidElement<{ value?: string; label?: string; disabled?: boolean; children?: ReactNode }>(child)) return [];
    const { value, label, disabled: ownDisabled, children: content } = child.props;
    if (child.type !== 'option') return optionsOf(content, child.type === 'optgroup' ? label : group, disabled || !!ownDisabled);
    const caption = label ?? text(content);
    return [{ value: value == null ? caption : String(value), label: caption, disabled: disabled || !!ownDisabled, group }];
  });
}

export function SearchableSelect({ children, searchable, ...props }: Props) {
  const options = optionsOf(children);
  // Once searchable, stay searchable: a list that grows past 10 while loading must not swap the control under the user.
  const wanted = !!searchable || options.length >= 10;
  const [sticky, setSticky] = useState(false);
  if (wanted && !sticky) setSticky(true);
  if (!wanted && !sticky) return <select {...props}>{children}</select>;
  return <SearchInput {...props} options={options} />;
}

function SearchInput({ id, name, className, disabled, required, value, onChange, options, ...aria }: Omit<Props, 'children' | 'searchable'> & { options: Option[] }) {
  const uid = useId();
  const list = `${uid}-options`;
  const input = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState<string | null>(null);
  const selected = options.find(option => option.value === value);
  const visible = options.filter(option => query.trim().toLowerCase().split(/\s+/).every(word => `${option.group ?? ''} ${option.label}`.toLowerCase().includes(word)));
  const enabled = visible.filter(option => !option.disabled);
  const highlight = enabled.find(option => option.value === active) ?? enabled[0];
  const shown = open && !disabled;
  const optionId = (option: Option) => `${list}-${options.indexOf(option)}`;

  useEffect(() => {
    input.current?.setCustomValidity(required && (!value || !selected || selected.disabled) ? 'Choose an option.' : '');
  }, [required, value, selected]);

  useEffect(() => {
    if (shown && highlight) document.getElementById(`${list}-${options.indexOf(highlight)}`)?.scrollIntoView?.({ block: 'nearest' });
  }, [shown, list, options, highlight]);

  function close() {
    setOpen(false);
    setQuery('');
  }
  function choose(option: Option) {
    if (option.disabled) return;
    const target = { value: option.value };
    if (option.value !== value) onChange({ target, currentTarget: target });
    close();
  }
  function keyboard(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing) return;
    if (event.key === 'Escape' && shown) {
      event.preventDefault();
      event.stopPropagation();
      close();
    } else if (event.key === 'Enter') {
      event.preventDefault();
      if (shown && highlight) choose(highlight);
      else if (!shown) { setOpen(true); setActive(value); }
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const index = shown && highlight ? enabled.indexOf(highlight) : enabled.findIndex(option => option.value === value);
      const next = !shown ? (index < 0 && event.key === 'ArrowUp' ? enabled.length - 1 : Math.max(0, index))
        : Math.max(0, Math.min(enabled.length - 1, index + (event.key === 'ArrowDown' ? 1 : -1)));
      setActive(enabled[next]?.value ?? null);
      setOpen(true);
    } else if (!shown && event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
      event.currentTarget.select();
    }
  }

  return <span className={`searchable-select${className ? ` ${className}` : ''}`}>
    <input {...aria} ref={input} id={id ?? uid} role="combobox" aria-autocomplete="list" aria-expanded={shown}
      aria-controls={shown ? list : undefined} aria-activedescendant={shown && highlight ? optionId(highlight) : undefined} aria-required={required || undefined}
      autoComplete="off" disabled={disabled} placeholder={selected?.label ?? 'Choose an option'} value={shown ? query : value ? selected?.label ?? '' : ''}
      onFocus={event => event.currentTarget.select()} onClick={() => { if (!shown) { setOpen(true); setActive(value); } }} onBlur={close} onKeyDownCapture={keyboard}
      onChange={event => { setQuery(event.target.value); setActive(null); setOpen(true); }} />
    {name ? <input type="hidden" name={name} value={value} disabled={disabled} /> : null}
    <span className="searchable-select-arrow" aria-hidden="true">▾</span>
    {shown ? <span className="searchable-select-popup" onMouseDown={event => event.preventDefault()}>
      <span id={list} role="listbox" aria-label={aria['aria-label'] ?? 'Options'} aria-labelledby={aria['aria-labelledby']}>
        {visible.map(option => <span key={option.value} id={optionId(option)} role="option" aria-selected={option.value === value}
          aria-disabled={option.disabled || undefined} data-active={option === highlight || undefined}
          onMouseDown={event => event.preventDefault()} onClick={event => { event.preventDefault(); choose(option); }}>
          {option.group ? <small>{option.group} · </small> : null}{option.label}
        </span>)}
      </span>
      {!visible.length ? <span className="searchable-select-empty" role="status">No matching options.</span> : null}
    </span> : null}
  </span>;
}
