import{n as e}from"./rolldown-runtime-sJBDdmOt.js";import{t}from"./react-DlPsW1c0.js";import{F as n,Ir as r,n as i,zr as a}from"./dist-ramiNyi6.js";import{i as o,r as s}from"./i18n-B9nFmsuB.js";import{t as c}from"./jsx-runtime-MKhVqBIO.js";import{n as l,t as u}from"./cloud-off-BVnjbdaY.js";import{n as d,t as f}from"./search-x-DKS_Uttw.js";import{a as p,i as m,t as h}from"./client-DN-mfaj7.js";import{n as g,t as _}from"./Button-EfFqPAOm.js";import{n as v,t as y}from"./ScreenState-FaLTl1nc.js";import{K as b,bt as x,d as S,j as C,w,wt as T,yt as E}from"./DataContext-DEYoDFPD.js";import{r as D,t as O}from"./BarcodeField-DI9Dxmgh.js";async function k(e,t){try{return await m(`/api/barcodes/${e}`,r,{signal:t})}catch(e){if(!(e instanceof h))throw e;return{product:null,from:null,off:e.status===0?`offline`:`down`}}}function A(e){let t=w(),n=b(),r=C(e)?.barcode.blocked??!1;return{barcode:!n||r?void 0:n.offEnabled?`on`:n.offHintAt?void 0:`ask`,onBarcodeConsent:e=>{let n=new Date().toISOString();T(t,e?{offEnabled:!0,offHintAt:n}:{offHintAt:n}).then(()=>e?E(t):void 0).catch(()=>{})}}}function j(e){let t=e.brand?.trim(),r=e.name?.trim(),i=t&&r&&!r.toLowerCase().includes(t.toLowerCase())?`${t} ${r}`:r||t,a=e.servingText?n(e.servingText):null;return{mode:`barcode`,name:i?i.slice(0,80):null,doseAmount:a?.amount??null,doseUnit:a?.unit??null}}function M({onDone:e,onPhoto:t,lookup:n=k}){let{t:r}=o(),[i,s]=(0,N.useState)(``),[c,l]=(0,N.useState)(),[d,p]=(0,N.useState)(!1),m=(0,N.useRef)(``);m.current=a(i)??``,(0,N.useEffect)(()=>()=>void(m.current=``),[]);let h=t=>{t.product?e(j(t.product)):l(t)},g=async()=>{let e=a(i);if(!e)return;p(!0);let t=await n(e).catch(()=>c);p(!1),m.current===e&&h(t)},v=c?.off===`down`||c?.off===`offline`,b=c?.off===`offline`?r(`supp.need_net`):v?r(`supp.bc_down_body`):c?.off===`disabled`||c?.off===`blocked`?r(`manual_dish.barcode.off_${c.off}`):a(i);return(0,P.jsxs)(`div`,{className:`supp-barcode`,children:[(0,P.jsx)(O,{quiet:!0,value:i,onChange:e=>{s(e),l(void 0)},lookup:n,onResult:h}),c&&(0,P.jsx)(y,{icon:v?(0,P.jsx)(u,{}):(0,P.jsx)(f,{}),tone:v?`warning`:`neutral`,role:`status`,title:r(v?`supp.bc_down`:`supp.bc_not_found`),action:(0,P.jsxs)(P.Fragment,{children:[t&&(0,P.jsx)(_,{onClick:t,children:r(`supp.way_photo`)}),(0,P.jsx)(_,{variant:t?`tonal`:`primary`,onClick:()=>e(),children:r(`supp.way_manual`)}),v&&(0,P.jsx)(_,{variant:`plain`,loading:d,onClick:()=>void g(),children:r(`common.retry`)})]}),children:b})]})}var N,P;function F(){return(F=e((()=>{N=t(),l(),d(),i(),p(),S(),x(),s(),D(),g(),v(),P=c(),M.__docgenInfo={description:`OCT-144 3.4–3.6 and D.2: barcode digits → the form; a miss offers the other ways.`,methods:[],displayName:`SupplementBarcode`,props:{onDone:{required:!0,tsType:{name:`signature`,type:`function`,raw:`(draft?: SupplementDraft) => void`,signature:{arguments:[{type:{name:`intersection`,raw:`Partial<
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