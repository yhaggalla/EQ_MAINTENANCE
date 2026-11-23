// Repair-U2 probe: which CSS rules style the viewer camera buttons (task-owned env only).
import fs from 'node:fs';
import { launch } from '../p03/cdp.mjs';
const [origin, out] = process.argv.slice(2);
const env = JSON.parse(fs.readFileSync('tmp/repair-u2/state/u2-env.json', 'utf8'));
const qc = env.byCode['SYN-QC01'];
const b = await launch({ port: 9396, gpu: 'swiftshader' });
await b.viewport(1440, 900);
await b.goto(`${origin}/harness/sign-in?user=eq&to=${encodeURIComponent('/eq-maintenance/eq/equipment/' + qc)}`);
for (let i = 0; i < 80; i++) { if (await b.eval("document.querySelector('.unified-qc')?.dataset.qcPhase === 'ready'")) break; await b.wait(250); }
const r = await b.eval(`(()=>{const out=[];for(const btn of document.querySelectorAll('.vp-camera-tools button, .label-seg button, .label-seg-title, .unified-qc .check')){const st=getComputedStyle(btn);const rules=[];for(const sh of document.styleSheets){let rs;try{rs=sh.cssRules}catch{continue}const walk=(list)=>{for(const ru of list){if(ru.cssRules&&!ru.selectorText){walk(ru.cssRules);continue}if(ru.selectorText&&btn.matches(ru.selectorText)&&/border|background|box-shadow/.test(ru.style.cssText))rules.push(ru.selectorText+' {'+ru.style.cssText.slice(0,120)+'}')}};walk(rs)}out.push({el:btn.className+' '+btn.textContent.trim().slice(0,20),border:st.borderTopWidth+' '+st.borderTopStyle,bg:st.backgroundColor,shadow:st.boxShadow,checked:btn.querySelector?.('input')?.checked,rules})}return out})()`);
fs.writeFileSync(out, JSON.stringify(r, null, 1));
await b.screenshot(out.replace(/\.json$/, '.png'));
await b.close();
