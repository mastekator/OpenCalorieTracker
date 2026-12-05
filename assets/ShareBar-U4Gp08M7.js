import{n as e}from"./rolldown-runtime-sJBDdmOt.js";import{t}from"./react-DlPsW1c0.js";import{i as n,r}from"./i18n-B7G4CcU3.js";import{t as i}from"./jsx-runtime-MKhVqBIO.js";import{n as a,t as o}from"./copy-CaNKB9WL.js";import{n as s,t as c}from"./download-C_8cVRQ1.js";import{n as l,t as u}from"./lock-b-lR8s8R.js";import{n as d,t as f}from"./share-CQTrFwv-.js";import{n as p,t as m}from"./Button-EfFqPAOm.js";import{i as h,n as g}from"./Toast-BY2Kqbfg.js";import{n as _,r as v,t as y}from"./CopySheet-CFOmS9UL.js";import{i as b,n as x,o as S,r as C,s as w}from"./format-BTj9CFrF.js";import{i as T,r as E}from"./export-DFIBfNmb.js";function D(e,t){return{from:e.from,to:e.to,days:e.days.map(e=>({date:e.date,state:e.state})),daysWithMeals:e.summary.daysWithMeals,norm:e.norm&&e.norm.kcal,average:e.summary.average,eaten:e.summary.eaten.kcal,budget:e.summary.budget&&e.summary.budget.kcal,happened:t?t.happened.slice(0,k):[],dishes:e.dishes.frequent.slice(0,k).map(e=>({name:e.name,times:e.times,kcalPerServing:e.kcalPerServing})),toTry:t?t.toTry.slice(0,k):[]}}function O(e,t,n,r){let{t:i,num:a}=r,o=[[i(`report.share.title_line`,{period:t}),j(e,r)]];if(e.average){let t=e.budget===null?a(e.eaten):i(`report.share.of`,{x:a(e.eaten),y:a(e.budget)}),s=[i(`report.share.kcal_line`,{avg:a(e.average.kcal),period:i(`report.share.per.${n}`),total:t}),M(e.average,r)];e.norm&&s.push(i(`report.share.days_line`,{in:a(A(e,`in`)),above:a(A(e,`above`)),below:a(A(e,`below`)),none:a(A(e,`none`))})),o.push(s)}return e.happened.length&&o.push([i(`report.ai.happened`),...e.happened.map(e=>`• ${e}`)]),e.dishes.length&&o.push([i(`report.share.dishes`),...e.dishes.map(e=>`• ${i(`report.share.dish_line`,{name:e.name,count:e.times,kcal:a(e.kcalPerServing)})}`)]),e.toTry.length&&o.push([i(`report.ai.to_try`),...e.toTry.map((e,t)=>`${t+1}. ${e}`)]),o.push([i(`report.disclaimer`),`— ${i(`common.appName`)}`]),o.map(e=>e.join(`
`)).join(`

`)}var k,A,j,M;function N(){return(N=e((()=>{k=3,A=(e,t)=>e.days.filter(e=>e.state===t).length,j=(e,{t,num:n})=>[t(`report.meta`,{count:e.days.length,n:e.daysWithMeals}),e.norm&&t(`report.share.norm`,{n:n(e.norm)})].filter(Boolean).join(` · `),M=(e,{t,num:n})=>t(`report.share.macros_line`,{p:n(e.proteinG),f:n(e.fatG),c:n(e.carbsG)})})))()}function P(){for(let e of Array.from(document.styleSheets)){let t;try{t=e.cssRules}catch{continue}for(let e of Array.from(t)){if(!(e instanceof CSSStyleRule)||e.selectorText!==`:root`)continue;let t=t=>e.style.getPropertyValue(t).trim();if(t(`--color-bg`))return{font:t(`--font-sans`),color:Object.fromEntries(z.map(e=>[e,t(`--color-${e}`)]))}}}return null}function F(e,t,n,r,i,a){e.beginPath(),e.roundRect(t,n,r,i,a)}function I(e,t,n,r){let i=[],a=``;for(let r of t.split(/\s+/)){let t=a?`${a} ${r}`:r;a&&e.measureText(t).width>n?(i.push(a),a=r):a=t}if(a&&i.push(a),i.length<=r)return i;let o=i.slice(0,r),s=o[r-1];for(;s&&e.measureText(`${s}…`).width>n;)s=s.slice(0,-1);return o[r-1]=`${s.trimEnd()}…`,o}function ee(e,t,n,r,i){let a=i/2;if(e.beginPath(),t===`in`)e.moveTo(n-a,r),e.lineTo(n-a/3,r+a*.6),e.lineTo(n+a,r-a*.6);else if(t===`above`||t===`below`){let i=t===`above`?-1:1;e.moveTo(n,r-i*a),e.lineTo(n,r+i*a),e.moveTo(n-a*.7,r+i*a*.3),e.lineTo(n,r+i*a),e.lineTo(n+a*.7,r+i*a*.3)}else t===`none`&&(e.moveTo(n-a*.7,r),e.lineTo(n+a*.7,r));e.stroke()}function L(e,t,n,r,i,a,o,s){if(e.save(),F(e,r,i,a,o,s),n===`none`)e.setLineDash([2,1.5]),e.lineWidth=.75,e.strokeStyle=t[`border-strong`],e.stroke();else if(e.fillStyle=n===`in`?t[`accent-soft`]:n===`above`?t[`warning-soft`]:t[`surface-2`],e.fill(),n===`above`){e.clip(),e.strokeStyle=t.warning,e.globalAlpha=.14,e.lineWidth=1.4;for(let t=-o;t<a;t+=4)e.beginPath(),e.moveTo(r+t,i+o),e.lineTo(r+t+o,i),e.stroke()}e.restore()}async function R({view:e,title:t,mode:n,locale:r,fmt:i}){let{t:a,num:o}=i,s=P();if(!s)throw Error(`No :root tokens`);let{color:c,font:l}=s;await document.fonts.ready;let u=document.createElement(`canvas`);u.width=B*H,u.height=V*H;let d=u.getContext(`2d`);if(!d)throw Error(`No 2d context`);d.scale(H,H),d.textBaseline=`top`;let f=(e,t=400)=>{d.font=`${t} ${e}px ${l}`};d.fillStyle=c.bg,d.fillRect(0,0,B,V);let p=U,m=(e,t,n,r,i=U)=>{f(t,n),d.fillStyle=r,d.fillText(e,i,p)};m(a(`report.share.kicker`).toUpperCase(),9,700,c.accent),p+=14,m(t,22,700,c.text),p+=28,m(j(e,i),10,400,c[`text-secondary`]),p+=20;let h=e.days.map(t=>e.norm||t.state===`none`?t.state:`has`),g=e.days.length?C(e.days[0].date):0,_=Math.ceil((g+e.days.length)/7),v=306/7,y=Math.min(v,(K-3*(_-1))/_),S=b(r,{weekday:`short`});f(8,500),d.fillStyle=c[`text-secondary`],d.textAlign=`center`;for(let e=0;e<7;e++)d.fillText(x(S.format(w(`2024-01-0${e+1}`))),U+e*46.714285714285715+v/2,p);p+=12,e.days.forEach((e,t)=>{let n=h[t],r=(g+t)%7,i=Math.floor((g+t)/7),a=U+r*46.714285714285715,o=p+i*(y+3);L(d,c,n,a,o,v,y,4);let s=y>=26;f(Math.min(8.5,y*.45),600),d.fillStyle=n===`none`?c[`text-secondary`]:q(c,n),d.textBaseline=`middle`,d.fillText(String(Number(e.date.slice(8))),a+v/2,o+(s?y*.36:y/2)),s&&n!==`has`&&(d.strokeStyle=d.fillStyle,d.lineWidth=1,d.lineCap=`round`,d.lineJoin=`round`,ee(d,n,a+v/2,o+y*.7,7)),d.textBaseline=`top`}),d.textAlign=`left`,p+=_*(y+3)-3+6;let T=e.norm?[`in`,`above`,`below`,`none`]:[`has`,`none`],E=U;f(7.5);for(let e of T){let t=a(`report.legend.${e===`has`?`plain`:e}`);L(d,c,e,E,p,10,10,2),d.fillStyle=c[`text-secondary`],d.textBaseline=`middle`,d.fillText(t,E+13,p+5),d.textBaseline=`top`,E+=13+d.measureText(t).width+8}if(p+=18,e.average){let t=e.average;[[a(`report.share.avg`),o(t.kcal)],[a(`report.share.total.${n}`),o(e.eaten)],[a(`report.share.macros`),[t.proteinG,t.fatG,t.carbsG].map(o).join(`/`)]].forEach(([e,t],n)=>{let r=U+n*110;d.fillStyle=c.surface,F(d,r,p,104,34,6),d.fill(),f(7.5),d.fillStyle=c[`text-secondary`],d.fillText(e,r+8,p+6),f(13,700),d.fillStyle=c.text,d.fillText(t,r+8,p+16)}),p+=42}let D=(e,t,n)=>{f(8.5);let r=t.map(e=>I(d,e,292,3)),i=22+r.reduce((e,t)=>e+t.length,0)*11.5+(t.length-1)*2+8;if(p+i>608)return;d.fillStyle=c.surface,F(d,U,p,W,i,8),d.fill();let a=p+8;f(10,700),d.fillStyle=c.text,d.fillText(e,28,a),a+=14,f(8.5),r.forEach((e,t)=>{let r=n(t);d.fillText(r,28,a);for(let t of e)d.fillText(t,U+(r?22:10),a),a+=11.5;a+=2}),p+=i+G};e.happened.length&&D(a(`report.ai.happened`),e.happened,()=>`•`),e.dishes.length&&D(a(`report.share.dishes`),[e.dishes.map(e=>`${e.name} ×${o(e.times)}`).join(` · `)],()=>``),e.toTry.length&&D(a(`report.ai.to_try`),e.toTry,e=>`${e+1}.`),f(7.5),d.fillStyle=c[`text-secondary`],d.textBaseline=`middle`,d.fillText(a(`report.disclaimer`),U,623),f(8.5,700);let O=a(`common.appName`),k=342-d.measureText(O).width;d.fillStyle=c.text,d.fillText(O,k,623);let A=k-4-14;d.fillStyle=c.accent,F(d,A,616,14,14,4),d.fill(),d.strokeStyle=c[`on-accent`],d.lineWidth=1;for(let e of[4.5,2.2])d.beginPath(),d.arc(A+7,623,e,0,Math.PI*2),d.stroke();return new Promise((e,t)=>u.toBlob(n=>n?e(n):t(Error(`toBlob`)),`image/png`))}var z,B,V,H,U,W,G,K,q;function J(){return(J=e((()=>{S(),N(),z=[`bg`,`surface`,`surface-2`,`border-strong`,`text`,`text-secondary`,`accent`,`on-accent`,`accent-soft`,`warning`,`warning-soft`],B=360,V=640,H=3,U=18,W=324,G=8,K=240,q=(e,t)=>t===`in`?e.accent:t===`above`?e.warning:e.text})))()}function Y({data:e,review:t,title:r,mode:i,render:a=R}){let{t:s,num:l,locale:d}=n(),p=h(),[g,v]=(0,X.useState)(null),[b,x]=(0,X.useState)(null),[S,C]=(0,X.useState)(!1),w=(0,X.useMemo)(()=>D(e,t),[e,t]),E=O(w,r,i,{t:s,num:l}),k=`report-${e.from}-${e.to}.png`;(0,X.useEffect)(()=>{let e=!0;return v(null),a({view:w,title:r,mode:i,locale:d,fmt:{t:s,num:l}}).then(t=>e&&v(new File([t],k,{type:`image/png`})),()=>{}),()=>{e=!1}},[w,r,i,d,k,a]);let A=async()=>{try{await navigator.share(g&&Q(g)?{files:[g],text:E}:{text:E})}catch(e){e.name!==`AbortError`&&C(!0)}},j=async()=>{await _(E)?p({text:s(`report.share.copied`)}):x(E)};return(0,Z.jsxs)(`div`,{className:`share-bar`,children:[(0,Z.jsxs)(`p`,{className:`share-bar__note`,children:[(0,Z.jsx)(u,{"aria-hidden":`true`}),s(`report.share.note`)]}),typeof navigator.share==`function`&&!S?(0,Z.jsxs)(m,{variant:`tonal`,onClick:()=>void A(),children:[(0,Z.jsx)(f,{"aria-hidden":`true`}),s(`report.share.button`)]}):(0,Z.jsxs)(`div`,{className:`share-bar__row`,children:[(0,Z.jsxs)(m,{variant:`tonal`,disabled:!g,onClick:()=>g&&T(g),children:[(0,Z.jsx)(c,{"aria-hidden":`true`}),s(`report.share.download`)]}),(0,Z.jsxs)(m,{variant:`tonal`,onClick:()=>void j(),children:[(0,Z.jsx)(o,{"aria-hidden":`true`}),s(`report.share.copy`)]})]}),(0,Z.jsx)(y,{text:b,title:s(`report.share.copy`),onClose:()=>x(null)})]})}var X,Z,Q;function $(){return($=e((()=>{X=t(),a(),s(),l(),d(),E(),r(),p(),v(),g(),J(),N(),Z=i(),Q=e=>!!navigator.canShare&&navigator.canShare({files:[e]}),Y.__docgenInfo={description:`«Share» (OCT-153 §4): the system menu with the PNG and the text at once, or
«Download image» and «Copy text» where the browser has no Web Share.`,methods:[],displayName:`ShareBar`,props:{data:{required:!0,tsType:{name:`ReportData`},description:``},review:{required:!0,tsType:{name:`union`,raw:`ReviewText | null`,elements:[{name:`ReviewText`},{name:`null`}]},description:`The AI text; null shares the numbers only (AC-4.7).`},title:{required:!0,tsType:{name:`string`},description:`The period as in the report's head, «October 2026».`},mode:{required:!0,tsType:{name:`union`,raw:`PeriodMode | 'custom'`,elements:[{name:`union`,raw:`'week' | 'month'`,elements:[{name:`literal`,value:`'week'`},{name:`literal`,value:`'month'`}]},{name:`literal`,value:`'custom'`}]},description:``},render:{required:!1,tsType:{name:`renderReportPng`},description:`Test seam: the picture without Canvas.`,defaultValue:{value:`async function renderReportPng({
  view,
  title,
  mode,
  locale,
  fmt,
}: Options) {
  const { t, num } = fmt;
  const tokens = lightTokens();
  if (!tokens) throw new Error('No :root tokens');
  const { color: c, font: family } = tokens;
  await document.fonts.ready;

  const canvas = document.createElement('canvas');
  canvas.width = W * SCALE;
  canvas.height = H * SCALE;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('No 2d context');
  ctx.scale(SCALE, SCALE);
  ctx.textBaseline = 'top';
  const font = (size: number, weight = 400) => {
    ctx.font = \`\${weight} \${size}px \${family}\`;
  };
  ctx.fillStyle = c.bg;
  ctx.fillRect(0, 0, W, H);

  let y = PAD;
  const text = (
    s: string,
    size: number,
    weight: number,
    fill: string,
    x = PAD,
  ) => {
    font(size, weight);
    ctx.fillStyle = fill;
    ctx.fillText(s, x, y);
  };

  // Head.
  text(t('report.share.kicker').toUpperCase(), 9, 700, c.accent);
  y += 14;
  text(title, 22, 700, c.text);
  y += 28;
  text(shareMeta(view, fmt), 10, 400, c['text-secondary']);
  y += 12 + GAP;

  // Calendar: Monday-first weeks of the period, the weekday names on top.
  const states = view.days.map((d) =>
    view.norm || d.state === 'none' ? d.state : 'has',
  );
  const lead = view.days.length ? columnOf(view.days[0]!.date) : 0;
  const rows = Math.ceil((lead + view.days.length) / 7);
  const cg = 3;
  const cw = (INNER - cg * 6) / 7;
  const ch = Math.min(cw, (CAL_MAX - cg * (rows - 1)) / rows);
  const weekday = dateFormat(locale, { weekday: 'short' });
  font(8, 500);
  ctx.fillStyle = c['text-secondary'];
  ctx.textAlign = 'center';
  for (let i = 0; i < 7; i++)
    ctx.fillText(
      capital(weekday.format(utc(\`2024-01-0\${i + 1}\`))), // 1 Jan 2024 is a Monday
      PAD + i * (cw + cg) + cw / 2,
      y,
    );
  y += 12;
  view.days.forEach((d, i) => {
    const state = states[i]!;
    const col = (lead + i) % 7;
    const row = Math.floor((lead + i) / 7);
    const x = PAD + col * (cw + cg);
    const top = y + row * (ch + cg);
    cell(ctx, c, state, x, top, cw, ch, 4);
    const big = ch >= 26;
    font(Math.min(8.5, ch * 0.45), 600);
    ctx.fillStyle = state === 'none' ? c['text-secondary'] : ink(c, state);
    ctx.textBaseline = 'middle';
    ctx.fillText(
      String(Number(d.date.slice(8))),
      x + cw / 2,
      top + (big ? ch * 0.36 : ch / 2),
    );
    if (big && state !== 'has') {
      ctx.strokeStyle = ctx.fillStyle;
      ctx.lineWidth = 1;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      icon(ctx, state, x + cw / 2, top + ch * 0.7, 7);
    }
    ctx.textBaseline = 'top';
  });
  ctx.textAlign = 'left';
  y += rows * (ch + cg) - cg + 6;

  // Legend: only the states the picture can show.
  const legend: DayState[] = view.norm
    ? ['in', 'above', 'below', 'none']
    : ['has', 'none'];
  let lx = PAD;
  font(7.5);
  for (const state of legend) {
    const label = t(\`report.legend.\${state === 'has' ? 'plain' : state}\`);
    cell(ctx, c, state, lx, y, 10, 10, 2);
    ctx.fillStyle = c['text-secondary'];
    ctx.textBaseline = 'middle';
    ctx.fillText(label, lx + 13, y + 5);
    ctx.textBaseline = 'top';
    lx += 13 + ctx.measureText(label).width + 8;
  }
  y += 10 + GAP;

  // Three numbers: average, total, macros.
  if (view.average) {
    const avg = view.average;
    const stats = [
      [t('report.share.avg'), num(avg.kcal)],
      [t(\`report.share.total.\${mode}\`), num(view.eaten)],
      [
        t('report.share.macros'),
        [avg.proteinG, avg.fatG, avg.carbsG].map(num).join('/'),
      ],
    ];
    const sw = (INNER - 12) / 3;
    stats.forEach(([label, value], i) => {
      const x = PAD + i * (sw + 6);
      ctx.fillStyle = c.surface;
      roundRect(ctx, x, y, sw, 34, 6);
      ctx.fill();
      font(7.5);
      ctx.fillStyle = c['text-secondary'];
      ctx.fillText(label!, x + 8, y + 6);
      font(13, 700);
      ctx.fillStyle = c.text;
      ctx.fillText(value!, x + 8, y + 16);
    });
    y += 34 + GAP;
  }

  // Sections on surface cards; the footer below them stays at the bottom.
  const foot = H - 14 - 10;
  const section = (
    heading: string,
    items: string[],
    marker: (i: number) => string,
  ) => {
    font(8.5);
    const wrapped = items.map((s) => wrap(ctx, s, INNER - 20 - 12, 3));
    const lines = wrapped.reduce((n, l) => n + l.length, 0);
    const h = 8 + 14 + lines * 11.5 + (items.length - 1) * 2 + 8;
    if (y + h > foot - GAP) return; // shortcut: a block that doesn't fit is left out; the text has it in full.
    ctx.fillStyle = c.surface;
    roundRect(ctx, PAD, y, INNER, h, 8);
    ctx.fill();
    let iy = y + 8;
    font(10, 700);
    ctx.fillStyle = c.text;
    ctx.fillText(heading, PAD + 10, iy);
    iy += 14;
    font(8.5);
    wrapped.forEach((ls, i) => {
      const m = marker(i);
      ctx.fillText(m, PAD + 10, iy);
      for (const l of ls) {
        ctx.fillText(l, PAD + (m ? 22 : 10), iy);
        iy += 11.5;
      }
      iy += 2;
    });
    y += h + GAP;
  };
  if (view.happened.length)
    section(t('report.ai.happened'), view.happened, () => '•');
  if (view.dishes.length)
    section(
      t('report.share.dishes'),
      [view.dishes.map((d) => \`\${d.name} ×\${num(d.times)}\`).join(' · ')],
      () => '',
    );
  if (view.toTry.length)
    section(t('report.ai.to_try'), view.toTry, (i) => \`\${i + 1}.\`);

  // Footer: disclaimer left, the app's mark and name right.
  font(7.5);
  ctx.fillStyle = c['text-secondary'];
  ctx.textBaseline = 'middle';
  ctx.fillText(t('report.disclaimer'), PAD, foot + 7);
  font(8.5, 700);
  const name = t('common.appName');
  const nx = W - PAD - ctx.measureText(name).width;
  ctx.fillStyle = c.text;
  ctx.fillText(name, nx, foot + 7);
  const mx = nx - 4 - 14;
  ctx.fillStyle = c.accent;
  roundRect(ctx, mx, foot, 14, 14, 4);
  ctx.fill();
  ctx.strokeStyle = c['on-accent'];
  ctx.lineWidth = 1;
  for (const r of [4.5, 2.2]) {
    ctx.beginPath();
    ctx.arc(mx + 7, foot + 7, r, 0, Math.PI * 2);
    ctx.stroke();
  }

  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('toBlob'))),
      'image/png',
    ),
  );
}`,computed:!1}}}}})))()}export{N as a,R as i,$ as n,D as o,J as r,Y as t};