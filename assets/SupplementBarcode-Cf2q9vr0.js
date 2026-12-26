import{n as e}from"./rolldown-runtime-sJBDdmOt.js";import{t}from"./react-DlPsW1c0.js";import{A as n,_a as r,ma as i,n as a}from"./dist-BQ6eNh9w.js";import{i as o,r as s}from"./i18n-DGn3XMuF.js";import{t as c}from"./jsx-runtime-MKhVqBIO.js";import{n as l,t as u}from"./cloud-off-BVnjbdaY.js";import{n as d,t as f}from"./search-x-DKS_Uttw.js";import{l as p,o as m,t as h,u as g}from"./client-B1SnQrxx.js";import{T as _,j as v,w as y}from"./user-BsNlfW6t.js";import{n as b,t as x}from"./Button-EfFqPAOm.js";import{n as S,t as C}from"./ScreenState-BcNd9Kp0.js";import{Ct as w,K as T,S as E,nt as D}from"./DataContext-Do0GkbvI.js";import{r as O,t as k}from"./BarcodeField-CD4ub-hB.js";async function A(e,t){try{return await m(`/api/barcodes/${e}`,i,{signal:t})}catch(e){if(!(e instanceof h)||g(e))throw e;return{product:null,from:null,off:e.status===0?`offline`:`down`}}}function j(e){let t=T(),n=w(),r=D(e)?.barcode.blocked??!1;return{barcode:!n||r?void 0:n.offEnabled?`on`:n.offHintAt?void 0:`ask`,onBarcodeConsent:e=>{let n=new Date().toISOString();v(t,e?{offEnabled:!0,offHintAt:n}:{offHintAt:n}).then(()=>e?y(t):void 0).catch(()=>{})}}}function M(e){let t=e.brand?.trim(),r=e.name?.trim(),i=t&&r&&!r.toLowerCase().includes(t.toLowerCase())?`${t} ${r}`:r||t,a=e.servingText?n(e.servingText):null;return{mode:`barcode`,name:i?i.slice(0,80):null,doseAmount:a?.amount??null,doseUnit:a?.unit??null}}function N({onDone:e,onPhoto:t,lookup:n=A}){let{t:i}=o(),[a,s]=(0,P.useState)(``),[c,l]=(0,P.useState)(),[d,p]=(0,P.useState)(!1),m=(0,P.useRef)(``);m.current=r(a)??``,(0,P.useEffect)(()=>()=>void(m.current=``),[]);let h=t=>{t.product?e({...M(t.product),barcode:m.current}):l(t)},g=async()=>{let e=r(a);if(!e)return;p(!0);let t=await n(e).catch(()=>c);p(!1),m.current===e&&h(t)},_=c?.off===`down`||c?.off===`offline`,v=c?.off===`offline`?i(`supp.need_net`):_?i(`supp.bc_down_retry`):c?.off===`disabled`||c?.off===`blocked`?i(`manual_dish.barcode.off_${c.off}`):r(a);return(0,F.jsxs)(`div`,{className:`supp-barcode`,children:[(0,F.jsx)(k,{quiet:!0,value:a,onChange:e=>{s(e),l(void 0)},lookup:n,onResult:h}),c&&(0,F.jsx)(C,{icon:_?(0,F.jsx)(u,{}):(0,F.jsx)(f,{}),tone:_?`warning`:`neutral`,role:`status`,title:i(_?`supp.bc_down`:`supp.bc_not_found`),action:(0,F.jsxs)(F.Fragment,{children:[t&&(0,F.jsx)(x,{onClick:t,children:i(`supp.way_snap`)}),(0,F.jsx)(x,{variant:t?`tonal`:`primary`,onClick:()=>m.current?e({mode:`code`,barcode:m.current}):e(),children:i(`supp.way_manual`)}),_&&(0,F.jsx)(x,{variant:`plain`,loading:d,onClick:()=>void g(),children:i(`common.retry`)})]}),children:v})]})}var P,F;function I(){return(I=e((()=>{P=t(),l(),d(),a(),p(),E(),_(),s(),O(),b(),S(),F=c(),N.__docgenInfo={description:`OCT-144 3.4–3.6 and D.2: barcode digits → the form; a miss offers the other ways.`,methods:[],displayName:`SupplementBarcode`,props:{onDone:{required:!0,tsType:{name:`signature`,type:`function`,raw:`(draft?: SupplementDraft) => void`,signature:{arguments:[{type:{name:`intersection`,raw:`Partial<
  Pick<
    SupplementLabel,
    'name' | 'doseAmount' | 'doseUnit' | 'composition' | 'dropped' | 'truncated'
  >
> & {
  /** The code read from the photo or typed; saved with the supplement (OCT-1041). */
  barcode?: string;
  /** Whose the composition is: label, base or both (ADR-0060 §7). */
  compositionSource?: CompositionSource | null;
} & (
    | { mode: 'label'; noBarcode?: boolean }
    | { mode: 'checked' | 'guess' | 'barcode' | 'both' }
    /** Only the code: it is not in the base, the rest is typed by hand. */
    | { mode: 'code' }
    | { mode: 'error'; error: ClientErrorCode }
  )`,elements:[{name:`Partial`,elements:[{name:`Pick`,elements:[{name:`SupplementLabel`},{name:`union`,raw:`'name' | 'doseAmount' | 'doseUnit' | 'composition' | 'dropped' | 'truncated'`,elements:[{name:`literal`,value:`'name'`},{name:`literal`,value:`'doseAmount'`},{name:`literal`,value:`'doseUnit'`},{name:`literal`,value:`'composition'`},{name:`literal`,value:`'dropped'`},{name:`literal`,value:`'truncated'`}]}],raw:`Pick<
  SupplementLabel,
  'name' | 'doseAmount' | 'doseUnit' | 'composition' | 'dropped' | 'truncated'
>`}],raw:`Partial<
  Pick<
    SupplementLabel,
    'name' | 'doseAmount' | 'doseUnit' | 'composition' | 'dropped' | 'truncated'
  >
>`},{name:`signature`,type:`object`,raw:`{
  /** The code read from the photo or typed; saved with the supplement (OCT-1041). */
  barcode?: string;
  /** Whose the composition is: label, base or both (ADR-0060 §7). */
  compositionSource?: CompositionSource | null;
}`,signature:{properties:[{key:`barcode`,value:{name:`string`,required:!1},description:`The code read from the photo or typed; saved with the supplement (OCT-1041).`},{key:`compositionSource`,value:{name:`union`,raw:`CompositionSource | null`,elements:[{name:`CompositionSource`},{name:`null`}],required:!1},description:`Whose the composition is: label, base or both (ADR-0060 §7).`}]}},{name:`unknown`}]},name:`draft`}],return:{name:`void`}}},description:`Found: the filled form (3.3); no draft: a blank one.`},onPhoto:{required:!1,tsType:{name:`signature`,type:`function`,raw:`() => void`,signature:{arguments:[],return:{name:`void`}}},description:`«Take a photo» after a miss.`},lookup:{required:!1,tsType:{name:`signature`,type:`function`,raw:`(code: string, signal?: AbortSignal) => Promise<BarcodeResult>`,signature:{arguments:[{type:{name:`string`},name:`code`},{type:{name:`AbortSignal`},name:`signal`}],return:{name:`Promise`,elements:[{name:`signature`,type:`object`,raw:`{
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
    // The demo's sheet says it; BarcodeField shows no answer of its own.
    if (!(err instanceof ApiError) || isDemoOff(err)) throw err;
    return {
      product: null,
      from: null,
      off: err.status === 0 ? 'offline' : 'down',
    };
  }
}`,computed:!1}}}}})))()}export{I as n,j as r,N as t};