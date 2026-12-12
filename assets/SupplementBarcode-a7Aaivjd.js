import{n as e}from"./rolldown-runtime-sJBDdmOt.js";import{t}from"./react-DlPsW1c0.js";import{ai as n,k as r,n as i,ni as a}from"./dist-BPEE7Jxc.js";import{i as o,r as s}from"./i18n-CERjk9EP.js";import{t as c}from"./jsx-runtime-MKhVqBIO.js";import{n as l,t as u}from"./cloud-off-BVnjbdaY.js";import{n as d,t as f}from"./search-x-DKS_Uttw.js";import{i as p,o as m,t as h}from"./client-xEcXSxvK.js";import{n as g,t as _}from"./Button-EfFqPAOm.js";import{n as v,t as y}from"./ScreenState-FaLTl1nc.js";import{Ct as b,F as x,O as S,Ot as C,X as w,p as T,wt as E}from"./DataContext-C4sy9NhK.js";import{r as D,t as O}from"./BarcodeField-_KJZYxv4.js";async function k(e,t){try{return await p(`/api/barcodes/${e}`,a,{signal:t})}catch(e){if(!(e instanceof h))throw e;return{product:null,from:null,off:e.status===0?`offline`:`down`}}}function A(e){let t=S(),n=w(),r=x(e)?.barcode.blocked??!1;return{barcode:!n||r?void 0:n.offEnabled?`on`:n.offHintAt?void 0:`ask`,onBarcodeConsent:e=>{let n=new Date().toISOString();C(t,e?{offEnabled:!0,offHintAt:n}:{offHintAt:n}).then(()=>e?b(t):void 0).catch(()=>{})}}}function j(e){let t=e.brand?.trim(),n=e.name?.trim(),i=t&&n&&!n.toLowerCase().includes(t.toLowerCase())?`${t} ${n}`:n||t,a=e.servingText?r(e.servingText):null;return{mode:`barcode`,name:i?i.slice(0,80):null,doseAmount:a?.amount??null,doseUnit:a?.unit??null}}function M({onDone:e,onPhoto:t,lookup:r=k}){let{t:i}=o(),[a,s]=(0,N.useState)(``),[c,l]=(0,N.useState)(),[d,p]=(0,N.useState)(!1),m=(0,N.useRef)(``);m.current=n(a)??``,(0,N.useEffect)(()=>()=>void(m.current=``),[]);let h=t=>{t.product?e(j(t.product)):l(t)},g=async()=>{let e=n(a);if(!e)return;p(!0);let t=await r(e).catch(()=>c);p(!1),m.current===e&&h(t)},v=c?.off===`down`||c?.off===`offline`,b=c?.off===`offline`?i(`supp.need_net`):v?i(`supp.bc_down_body`):c?.off===`disabled`||c?.off===`blocked`?i(`manual_dish.barcode.off_${c.off}`):n(a);return(0,P.jsxs)(`div`,{className:`supp-barcode`,children:[(0,P.jsx)(O,{quiet:!0,value:a,onChange:e=>{s(e),l(void 0)},lookup:r,onResult:h}),c&&(0,P.jsx)(y,{icon:v?(0,P.jsx)(u,{}):(0,P.jsx)(f,{}),tone:v?`warning`:`neutral`,role:`status`,title:i(v?`supp.bc_down`:`supp.bc_not_found`),action:(0,P.jsxs)(P.Fragment,{children:[t&&(0,P.jsx)(_,{onClick:t,children:i(`supp.way_photo`)}),(0,P.jsx)(_,{variant:t?`tonal`:`primary`,onClick:()=>e(),children:i(`supp.way_manual`)}),v&&(0,P.jsx)(_,{variant:`plain`,loading:d,onClick:()=>void g(),children:i(`common.retry`)})]}),children:b})]})}var N,P;function F(){return(F=e((()=>{N=t(),l(),d(),i(),m(),T(),E(),s(),D(),g(),v(),P=c(),M.__docgenInfo={description:`OCT-144 3.4–3.6 and D.2: barcode digits → the form; a miss offers the other ways.`,methods:[],displayName:`SupplementBarcode`,props:{onDone:{required:!0,tsType:{name:`signature`,type:`function`,raw:`(draft?: SupplementDraft) => void`,signature:{arguments:[{type:{name:`intersection`,raw:`Partial<
  Pick<SupplementLabel, 'name' | 'doseAmount' | 'doseUnit'>
> &
  (
    | { mode: 'label' | 'checked' | 'guess' | 'barcode' }
    | { mode: 'error'; error: ClientErrorCode }
  )`,elements:[{name:`Partial`,elements:[{name:`Pick`,elements:[{name:`SupplementLabel`},{name:`union`,raw:`'name' | 'doseAmount' | 'doseUnit'`,elements:[{name:`literal`,value:`'name'`},{name:`literal`,value:`'doseAmount'`},{name:`literal`,value:`'doseUnit'`}]}],raw:`Pick<SupplementLabel, 'name' | 'doseAmount' | 'doseUnit'>`}],raw:`Partial<
  Pick<SupplementLabel, 'name' | 'doseAmount' | 'doseUnit'>
>`},{name:`unknown`}]},name:`draft`}],return:{name:`void`}}},description:`Found: the filled form (3.3); no draft: a blank one.`},onPhoto:{required:!1,tsType:{name:`signature`,type:`function`,raw:`() => void`,signature:{arguments:[],return:{name:`void`}}},description:`«By photo» after a miss; only with AI.`},lookup:{required:!1,tsType:{name:`signature`,type:`function`,raw:`(code: string, signal?: AbortSignal) => Promise<BarcodeResult>`,signature:{arguments:[{type:{name:`string`},name:`code`},{type:{name:`AbortSignal`},name:`signal`}],return:{name:`Promise`,elements:[{name:`signature`,type:`object`,raw:`{
  product: Product | null;
  from: 'mine' | 'off' | 'local' | null;
  off: OffStatus | 'offline';
}`,signature:{properties:[{key:`product`,value:{name:`union`,raw:`Product | null`,elements:[{name:`Product`},{name:`null`}],required:!0}},{key:`from`,value:{name:`union`,raw:`'mine' | 'off' | 'local' | null`,elements:[{name:`literal`,value:`'mine'`},{name:`literal`,value:`'off'`},{name:`literal`,value:`'local'`},{name:`null`}],required:!0}},{key:`off`,value:{name:`union`,raw:`OffStatus | 'offline'`,elements:[{name:`OffStatus`},{name:`literal`,value:`'offline'`}],required:!0}}]}}],raw:`Promise<BarcodeResult>`}}},description:``,defaultValue:{value:`async function lookupSupplement(
  code: string,
  signal?: AbortSignal,
): Promise<BarcodeResult> {
  try {
    return await api(\`/api/barcodes/\${code}\`, barcodeLookupSchema, { signal });
  } catch (err) {
    if (!(err instanceof ApiError)) throw err;
    return {
      product: null,
      from: null,
      off: err.status === 0 ? 'offline' : 'down',
    };
  }
}`,computed:!1}}}}})))()}export{F as n,A as r,M as t};