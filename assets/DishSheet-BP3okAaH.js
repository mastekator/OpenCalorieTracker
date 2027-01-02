import{n as e}from"./rolldown-runtime-sJBDdmOt.js";import{t}from"./react-DlPsW1c0.js";import{Hi as n,Qa as r,_t as ee,ea as i,f as te,ma as a,n as o,pt as s,yt as c}from"./dist-DERx-sFC.js";import{a as ne,i as re,o as l,r as u}from"./i18n-CrhYdDY-.js";import{t as d}from"./jsx-runtime-MKhVqBIO.js";import{n as f,t as ie}from"./chart-pie-Bq3cJs0q.js";import{n as ae,t as oe}from"./info-CIsPC-kl.js";import{n as se,t as ce}from"./search-CfcSeMG8.js";import{n as p,t as le}from"./undo-2-B2tQ_5QP.js";import{n as ue,t as de}from"./x-DDag5CR1.js";import{t as fe}from"./react-dom-B2lTHb2f.js";import{n as m,t as h}from"./Button-EfFqPAOm.js";import{i as pe,n as g}from"./Toast-__iixNKn.js";import{n as me,r as _,t as he}from"./List-C5EVo7qj.js";import{n as v,t as ge}from"./Sheet-5EdcNYrJ.js";import{n as y,t as _e}from"./Field-BpAK_ckN.js";import{r as ve,t as b}from"./weightUnits-BcuvizhE.js";import{a as ye,i as be,n as xe,r as Se,t as Ce}from"./PackageMicrosForm-DuxnOsNt.js";import{n as x,t as we}from"./DishMicros-DYUGFzKY.js";import{n as S,t as Te}from"./WeightStepper-dQsWJqFp.js";import{n as Ee,r as C}from"./ManualDishSheet-VOaKjV1H.js";import{i as w,n as De,r as Oe,t as ke}from"./EdibleBlock-Bwwodz34.js";import{c as Ae,l as T,n as E,t as je}from"./AmountPicker-DoN5ppCG.js";import{n as Me,t as Ne}from"./AltBarcodeHint-RWj52YSE.js";import{n as D,t as Pe}from"./DishSourceBlock-DGs55zxh.js";import"./DishSheet-B9-0cqDt.js";function Fe({name:e,grams:t,unit:ee,units:i,foods:te,history:a,products:o,recipes:s,onPick:c,onClose:ne}){let{t:l}=re(),u=ve(i,ee),[d,f]=(0,O.useState)(e);return(0,k.jsx)(ge,{open:!0,onClose:ne,title:l(`edit.dish.replace.title`),children:(0,k.jsxs)(`div`,{className:`manual-dish`,children:[(0,k.jsx)(_e,{label:l(`manual_dish.search.label`),type:`search`,maxLength:80,value:d,onFocus:e=>e.currentTarget.select(),onChange:e=>f(e.target.value),autoComplete:`off`,action:d&&(0,k.jsx)(`button`,{type:`button`,className:`field__action`,"aria-label":l(`manual_dish.search.clear`),onClick:()=>f(``),children:(0,k.jsx)(de,{"aria-hidden":`true`})})}),(0,k.jsxs)(`p`,{className:`food-search__note`,children:[(0,k.jsx)(oe,{"aria-hidden":`true`}),l(`edit.dish.replace.note`,{w:u.text(t)})]}),(0,k.jsx)(Ee,{query:d,units:i,grams:t,recipes:s,products:o.filter(e=>e.savedAt&&e.kcal100!=null),history:a,foods:te,onRecipe:e=>c({name:e.name,unit:`g`,...n(e),source:`recipe`,recipeId:e.id}),onHistory:e=>c({name:e.name,unit:e.unit??`g`,...A(e,e.grams),...e.micros&&{micros:r(e.micros,t=>t*100/e.grams)},...e.foodId?{source:`food`,foodId:e.foodId}:{source:`manual`}}),onProduct:e=>c({name:e.name??e.brand??e.code,unit:e.per??`g`,kcal:e.kcal100,proteinG:e.protein100??0,fatG:e.fat100??0,carbsG:e.carbs100??0,source:`barcode`,barcode:e.code,...e.micros&&{micros:e.micros}}),onFood:e=>c({name:e.name,unit:e.per,kcal:e.kcal100,proteinG:e.protein100,fatG:e.fat100,carbsG:e.carbs100,source:`food`,foodId:e.id,...e.micros100&&{micros:e.micros100}})})]})})}var O,k,A;function j(){return(j=e((()=>{O=t(),ae(),ue(),o(),u(),y(),v(),b(),C(),k=d(),A=(e,t)=>({kcal:e.kcal*100/t,proteinG:e.proteinG*100/t,fatG:e.fatG*100/t,carbsG:e.carbsG*100/t}),Fe.__docgenInfo={description:`Sheet «Replace the dish» (OCT-587 4.2): the manual search with the dish's name.`,methods:[],displayName:`ReplaceDishSheet`,props:{foods:{required:!1,tsType:{name:`signature`,type:`function`,raw:`(
  q: string,
  offset: number,
  signal: AbortSignal,
) => Promise<FoodSearchResponse>`,signature:{arguments:[{type:{name:`string`},name:`q`},{type:{name:`number`},name:`offset`},{type:{name:`AbortSignal`},name:`signal`}],return:{name:`Promise`,elements:[{name:`FoodSearchResponse`}],raw:`Promise<FoodSearchResponse>`}}},description:``},history:{required:!1,tsType:{name:`signature`,type:`function`,raw:`(q: string) => Promise<HistoryDish[]>`,signature:{arguments:[{type:{name:`string`},name:`q`}],return:{name:`Promise`,elements:[{name:`Array`,elements:[{name:`intersection`,raw:`Nutrients & {
  name: string;
  grams: number;
  unit?: DishUnit;
  eatenAt: string;
  /** Logged from the food database (ADR-0042 §5). */
  foodId?: string;
  /** A dish with parts, as it was logged (ADR-0084 §9). */
  parts?: MealItem[];
}`,elements:[{name:`Nutrients`},{name:`signature`,type:`object`,raw:`{
  name: string;
  grams: number;
  unit?: DishUnit;
  eatenAt: string;
  /** Logged from the food database (ADR-0042 §5). */
  foodId?: string;
  /** A dish with parts, as it was logged (ADR-0084 §9). */
  parts?: MealItem[];
}`,signature:{properties:[{key:`name`,value:{name:`string`,required:!0}},{key:`grams`,value:{name:`number`,required:!0}},{key:`unit`,value:{name:`DishUnit`,required:!1}},{key:`eatenAt`,value:{name:`string`,required:!0}},{key:`foodId`,value:{name:`string`,required:!1},description:`Logged from the food database (ADR-0042 §5).`},{key:`parts`,value:{name:`Array`,elements:[{name:`MealItem`}],raw:`MealItem[]`,required:!1},description:`A dish with parts, as it was logged (ADR-0084 §9).`}]}}]}],raw:`HistoryDish[]`}],raw:`Promise<HistoryDish[]>`}}},description:``},products:{required:!0,tsType:{name:`Array`,elements:[{name:`Product`}],raw:`Product[]`},description:``},recipes:{required:!0,tsType:{name:`Array`,elements:[{name:`Recipe`}],raw:`Recipe[]`},description:``},name:{required:!0,tsType:{name:`string`},description:`The dish's name: the starting query.`},grams:{required:!0,tsType:{name:`number`},description:`The dish's weight: it stays, calories are shown for it.`},unit:{required:!1,tsType:{name:`DishUnit`},description:``},units:{required:!0,tsType:{name:`Units`},description:``},onPick:{required:!0,tsType:{name:`signature`,type:`function`,raw:`(swap: Swap) => void`,signature:{arguments:[{type:{name:`intersection`,raw:`Nutrients & {
  name: string;
  unit: DishUnit;
  source: DishItemInput['source'];
  foodId?: string;
  barcode?: string;
  recipeId?: number;
}`,elements:[{name:`Nutrients`},{name:`signature`,type:`object`,raw:`{
  name: string;
  unit: DishUnit;
  source: DishItemInput['source'];
  foodId?: string;
  barcode?: string;
  recipeId?: number;
}`,signature:{properties:[{key:`name`,value:{name:`string`,required:!0}},{key:`unit`,value:{name:`DishUnit`,required:!0}},{key:`source`,value:{name:`DishItemInput['source']`,raw:`DishItemInput['source']`,required:!0}},{key:`foodId`,value:{name:`string`,required:!1}},{key:`barcode`,value:{name:`string`,required:!1}},{key:`recipeId`,value:{name:`number`,required:!1}}]}}]},name:`swap`}],return:{name:`void`}}},description:`A row tapped: the dish is replaced at once, no amount sheet (OCT-587 4.2).`},onClose:{required:!0,tsType:{name:`signature`,type:`function`,raw:`() => void`,signature:{arguments:[],return:{name:`void`}}},description:``}}}})))()}function M({original:e,grams:t,units:n,source:r,alt:o,lookup:l,product:u,amount:d,edible:f,onDone:ae,onDelete:oe,onClose:se,amountTitle:p,edibleTitle:ue,deleteLabel:de,title:fe,find:m,revert:g,microsSource:_,packMicros:v,onSplit:y,splitDisabled:b=!1,splitQuiet:xe=!1,splitLabel:Se}){let{t:x,num:S}=re(),Ee=pe(),[C,w]=(0,N.useState)(e.name),[T,E]=(0,N.useState)(t>=a.min&&t<=a.max?t:null),[Me,D]=(0,N.useState)(!1),O=(0,N.useRef)(null),[k,A]=(0,N.useState)(),[j,M]=(0,N.useState)(!1),[I,Le]=(0,N.useState)(),[L,Re]=(0,N.useState)(u),[R,ze]=(0,N.useState)(d??{mode:`weight`,value:t}),[Be,Ve]=(0,N.useState)({}),[z,B]=(0,N.useState)(f),[He,V]=(0,N.useState)(!1),[H,U]=(0,N.useState)({}),W=L&&{...L,...Be},[G,K]=(0,N.useState)(o&&{kind:`offer`,code:o.code,...o.product?.kcal100!=null&&{product:{name:s(o.product,o.product.kcal100,e.name).name,kcal100:o.product.kcal100,mine:o.from===`mine`}}}),q=I?{...I,grams:100}:k?.dish??e,J=L?.per??q.unit??`g`,Y=ve(n,J),X=x(J===`ml`?`edit.weight.label_ml`:`edit.weight.label`,{dish:C.trim()||q.name}),Ue=J===`ml`&&(k?.dish||r&&r.kind!==`code`),Z=i(q,T??t),We=be(Z.micros,ye(H,T??t)),Ge=(t,n)=>{if(n.product?.kcal100==null||!n.from)return!1;let r={...s(n.product,n.product.kcal100,e.name),from:n.from};A({barcode:t,dish:r}),B(void 0),w(r.name),D(!1),Re(n.product),Ve({}),U({}),V(!1);let i=c(n.product);return ze(i),E(Ae(n.product)?ee(n.product,i):r.grams),!0},Ke=async()=>{if(!o||G?.kind!==`offer`)return;let e=r?.kind===`code`;if(Ge(o.code,{product:o.product,from:o.from??null}))return K({kind:`result`,result:{product:o.product,from:o.from,off:`found`},ai:e});A({barcode:o.code}),U({}),K({kind:`searching`,code:o.code});let t;try{t=l?await l(o.code):{product:null,from:null,off:`down`}}catch{t={product:null,from:null,off:`down`}}Ge(o.code,t),K({kind:`result`,result:t,ai:e})},qe=k?.dish?null:r?.servingG,Je=()=>{let e=C.trim();return e?T!==null&&(ae(e,T,I?{swap:I}:k,L&&R,L&&Be,z,...Object.keys(H).length?[H]:[]),!0):((0,P.flushSync)(()=>D(!0)),O.current?.focus(),!1)},Ye=e=>{M(!1),Le(e),w(e.name),D(!1),B(void 0),E(T??t)},Xe=()=>{Le(void 0),w(e.name),B(f)},Q=I?i(e,T??t).kcal:g?.kcal,$=k?.barcode??r?.code;return He?(0,F.jsx)(Ce,{product:`${C.trim()||q.name}${ne}${Y.text(T??t)}`,unit:J,grams:T??t,micros:We,barcode:!!$,read:v?.read,onBack:()=>V(!1),onSave:e=>{(0,P.flushSync)(()=>V(!1)),U(t=>({...t,...e})),Ee({text:x($?`micros.pack.saved_barcode`:`micros.pack.saved`)})}}):j&&m?(0,F.jsx)(Fe,{...m,name:C.trim()||e.name,grams:T??t,unit:J,units:n,onPick:Ye,onClose:()=>M(!1)}):(0,F.jsx)(ge,{open:!0,onClose:se,title:fe??x(`edit.dish.title`),footer:(0,F.jsxs)(F.Fragment,{children:[(0,F.jsx)(h,{onClick:Je,children:x(`edit.dish.done`)}),(0,F.jsx)(h,{variant:`danger-plain`,onClick:oe,children:de??x(`edit.dish.delete`)})]}),children:(0,F.jsxs)(`div`,{className:`dish-sheet`,children:[(0,F.jsx)(_e,{ref:O,label:x(`edit.dish.name`),value:C,hint:x(`edit.dish.name_hint`),error:Me?x(`edit.dish.name_err`):void 0,onChange:e=>{w(e.target.value),D(!1)},action:m&&!I&&!k&&!g&&(0,F.jsxs)(h,{variant:`tonal`,small:!0,onClick:()=>M(!0),children:[(0,F.jsx)(ce,{"aria-hidden":`true`}),x(`edit.dish.find`)]})}),z&&!z.unlinked&&!W?(0,F.jsx)(ke,{edible:z,title:ue,name:C.trim()||q.name,units:n,onChange:(e,t)=>{B(e),E(t)}}):W?(0,F.jsx)(je,{title:p,product:W,amount:R,grams:T,units:n,label:X,onChange:(e,t)=>{ze(e),E(t)},onPack:e=>Ve(t=>({...t,...e}))},W.code):z?(0,F.jsxs)(`div`,{className:`amount__head`,children:[(0,F.jsx)(`span`,{className:`amount__label`,children:x(`edit.edible.weight`)}),(0,F.jsx)(`div`,{className:`portion__grams`,children:(0,F.jsx)(Te,{grams:T,units:n,unit:J,label:X,onChange:E})})]}):(0,F.jsx)(Te,{grams:T,units:n,unit:J,label:X,onChange:E}),z?.unlinked&&!W&&(0,F.jsxs)(`p`,{className:`dish-sheet__serving dish-sheet__manual`,children:[x(`edit.edible.manual`,{gross:Y.text(z.grossG),kind:z.whole?x(`edit.edible.whole`):x(`edit.edible.gross_kind.${te(z.key)}`)}),` `,(0,F.jsx)(h,{variant:`plain`,small:!0,"aria-label":x(`edit.edible.relink_label`,{dish:C.trim()||q.name}),onClick:()=>{let e={...z,unlinked:void 0};B(e),E(Oe(e))},children:x(`edit.edible.relink`)})]}),Ue&&(0,F.jsx)(`p`,{className:`dish-sheet__serving`,children:x(`edit.dish.unit_from_pack`)}),qe&&!L&&(0,F.jsx)(`p`,{className:`dish-sheet__serving`,children:x(`edit.dish.serving`,{weight:Y.text(qe)})}),(0,F.jsxs)(`p`,{className:`dish-sheet__numbers tabular-nums`,"aria-live":`polite`,children:[(0,F.jsx)(`span`,{className:`dish-sheet__kcal`,children:x(`meal.kcal`,{n:S(Z.kcal)})}),` `,x(`edit.macros`,{p:S(Z.proteinG),f:S(Z.fatG),c:S(Z.carbsG)})]}),z&&!z.unlinked&&!W&&(0,F.jsx)(De,{edible:z,original:q}),Q!==void 0&&(0,F.jsxs)(`div`,{className:`dish-sheet__swap tabular-nums`,role:`status`,children:[(0,F.jsx)(`span`,{"aria-hidden":`true`,children:Ie(x(`edit.dish.replaced`,{old:`\0`,new:S(Math.round(Z.kcal)),w:Y.text(T??t)}),S(Math.round(Q)))}),(0,F.jsx)(`span`,{className:`dish-sheet__sr`,children:x(`edit.dish.replaced_sr`,{old:S(Math.round(Q)),new:S(Math.round(Z.kcal)),w:Y.text(T??t)})}),(0,F.jsxs)(h,{variant:`plain`,small:!0,onClick:I?Xe:g?.onRevert,children:[(0,F.jsx)(le,{"aria-hidden":`true`}),x(`edit.dish.undo`)]})]}),r&&!I&&(0,F.jsx)(Pe,{kind:k?.dish?k.dish.from===`mine`?`mine`:`barcode`:r.kind,code:k?.barcode??r.code,original:q,savedAt:k?.dish?void 0:r.savedAt}),G&&!I&&(0,F.jsx)(Ne,{state:G,onReplace:()=>void Ke()}),_&&(0,F.jsx)(we,{micros:We,source:I?I.source:k?.dish?`barcode`:_,amount:Y.text(T??t),units:n,onPack:v&&!I?()=>V(!0):void 0}),y&&(0,F.jsx)(he,{children:(0,F.jsx)(me,{accent:!xe,chevron:!0,icon:(0,F.jsx)(ie,{}),disabled:b||T===null,onClick:()=>{!b&&T!==null&&Je()&&y()},children:Se??x(`split.dish`)})})]})})}function Ie(e,t){let[n,r]=e.split(`\0`);return(0,F.jsxs)(F.Fragment,{children:[n,(0,F.jsx)(`del`,{children:t}),r]})}var N,P,F;function I(){return(I=e((()=>{N=t(),f(),se(),p(),P=fe(),o(),Se(),u(),Me(),E(),T(),m(),x(),_(),D(),w(),b(),y(),j(),xe(),v(),g(),S(),l(),F=d(),M.__docgenInfo={description:`Sheet «Dish» (OCT-16 4.4): rename, weight with live numbers, delete. The screen mounts it while open.`,methods:[],displayName:`DishSheet`,props:{original:{required:!0,tsType:{name:`intersection`,raw:`Nutrients & { name: string; grams: number; unit?: DishUnit }`,elements:[{name:`Nutrients`},{name:`signature`,type:`object`,raw:`{ name: string; grams: number; unit?: DishUnit }`,signature:{properties:[{key:`name`,value:{name:`string`,required:!0}},{key:`grams`,value:{name:`number`,required:!0}},{key:`unit`,value:{name:`DishUnit`,required:!1}}]}}]},description:"Values every recalculation starts from (AC-3.2); `name` is the current name."},grams:{required:!0,tsType:{name:`number`},description:`Current weight on the screen.`},units:{required:!0,tsType:{name:`Units`},description:``},source:{required:!1,tsType:{name:`signature`,type:`object`,raw:`{
  /** \`code\`: an AI dish with \`alt\`, only its code shows (OCT-383 3.4). */
  kind: PackageKind | 'code';
  code: string | null;
  servingG?: number | null;
  savedAt?: string;
}`,signature:{properties:[{key:`kind`,value:{name:`union`,raw:`PackageKind | 'code'`,elements:[{name:`union`,raw:`'barcode' | 'label' | 'mine'`,elements:[{name:`literal`,value:`'barcode'`},{name:`literal`,value:`'label'`},{name:`literal`,value:`'mine'`}]},{name:`literal`,value:`'code'`}],required:!0},description:"`code`: an AI dish with `alt`, only its code shows (OCT-383 3.4)."},{key:`code`,value:{name:`union`,raw:`string | null`,elements:[{name:`string`},{name:`null`}],required:!0}},{key:`servingG`,value:{name:`union`,raw:`number | null`,elements:[{name:`number`},{name:`null`}],required:!1}},{key:`savedAt`,value:{name:`string`,required:!1}}]}},description:`A package dish: where its numbers come from, and the package's serving if known (OCT-313 2.6).`},alt:{required:!1,tsType:{name:`MergedDish['alt']`,raw:`MergedDish['alt']`},description:"Another code the AI read on the package (ADR-0036 §5); `lookup` searches it when it has no product."},lookup:{required:!1,tsType:{name:`signature`,type:`function`,raw:`(code: string) => Promise<BarcodeResult>`,signature:{arguments:[{type:{name:`string`},name:`code`}],return:{name:`Promise`,elements:[{name:`signature`,type:`object`,raw:`{
  product: Product | null;
  from: 'mine' | 'off' | 'local' | null;
  off: OffStatus | 'offline';
}`,signature:{properties:[{key:`product`,value:{name:`union`,raw:`Product | null`,elements:[{name:`Product`},{name:`null`}],required:!0}},{key:`from`,value:{name:`union`,raw:`'mine' | 'off' | 'local' | null`,elements:[{name:`literal`,value:`'mine'`},{name:`literal`,value:`'off'`},{name:`literal`,value:`'local'`},{name:`null`}],required:!0}},{key:`off`,value:{name:`union`,raw:`OffStatus | 'offline'`,elements:[{name:`OffStatus`},{name:`literal`,value:`'offline'`}],required:!0}}]}}],raw:`Promise<BarcodeResult>`}}},description:``},product:{required:!1,tsType:{name:`Product`},description:`The dish's product: the weight becomes «How much you ate» (ADR-0037 §5).`},amount:{required:!1,tsType:{name:`Amount`},description:`The amount the dish is at; none: its grams.`},edible:{required:!1,tsType:{name:`intersection`,raw:`Edible & {
  chosen?: true;
  unlinked?: true;
  whole?: true;
}`,elements:[{name:`Edible`},{name:`signature`,type:`object`,raw:`{
  chosen?: true;
  unlinked?: true;
  whole?: true;
}`,signature:{properties:[{key:`chosen`,value:{name:`literal`,value:`true`,required:!1}},{key:`unlinked`,value:{name:`literal`,value:`true`,required:!1}},{key:`whole`,value:{name:`literal`,value:`true`,required:!1}}]}}]},description:`Gross weight → edible share (ADR-0039 §5): «Peeled · Whole» and «Change %» instead of the weight.`},onDone:{required:!0,tsType:{name:`signature`,type:`function`,raw:`(
  name: string,
  grams: number,
  replaced?: Replaced,
  amount?: Amount,
  pack?: Pack,
  edible?: RowEdible,
  micros100?: Pack100,
) => void`,signature:{arguments:[{type:{name:`string`},name:`name`},{type:{name:`number`},name:`grams`},{type:{name:`union`,raw:`| {
    barcode: string;
    dish?: Nutrients & {
      name: string;
      grams: number;
      unit: DishUnit;
      from: NonNullable<BarcodeResult['from']>;
    };
  }
| { swap: Swap }`,elements:[{name:`signature`,type:`object`,raw:`{
  barcode: string;
  dish?: Nutrients & {
    name: string;
    grams: number;
    unit: DishUnit;
    from: NonNullable<BarcodeResult['from']>;
  };
}`,signature:{properties:[{key:`barcode`,value:{name:`string`,required:!0}},{key:`dish`,value:{name:`intersection`,raw:`Nutrients & {
  name: string;
  grams: number;
  unit: DishUnit;
  from: NonNullable<BarcodeResult['from']>;
}`,elements:[{name:`Nutrients`},{name:`signature`,type:`object`,raw:`{
  name: string;
  grams: number;
  unit: DishUnit;
  from: NonNullable<BarcodeResult['from']>;
}`,signature:{properties:[{key:`name`,value:{name:`string`,required:!0}},{key:`grams`,value:{name:`number`,required:!0}},{key:`unit`,value:{name:`DishUnit`,required:!0}},{key:`from`,value:{name:`NonNullable`,elements:[{name:`union`,raw:`BarcodeResult['from']`}],raw:`NonNullable<BarcodeResult['from']>`,required:!0}}]}}],required:!1}}]}},{name:`signature`,type:`object`,raw:`{ swap: Swap }`,signature:{properties:[{key:`swap`,value:{name:`intersection`,raw:`Nutrients & {
  name: string;
  unit: DishUnit;
  source: DishItemInput['source'];
  foodId?: string;
  barcode?: string;
  recipeId?: number;
}`,elements:[{name:`Nutrients`},{name:`signature`,type:`object`,raw:`{
  name: string;
  unit: DishUnit;
  source: DishItemInput['source'];
  foodId?: string;
  barcode?: string;
  recipeId?: number;
}`,signature:{properties:[{key:`name`,value:{name:`string`,required:!0}},{key:`unit`,value:{name:`DishUnit`,required:!0}},{key:`source`,value:{name:`DishItemInput['source']`,raw:`DishItemInput['source']`,required:!0}},{key:`foodId`,value:{name:`string`,required:!1}},{key:`barcode`,value:{name:`string`,required:!1}},{key:`recipeId`,value:{name:`number`,required:!1}}]}}],required:!0}}]}}]},name:`replaced`},{type:{name:`Amount`},name:`amount`},{type:{name:`Omit`,elements:[{name:`PackPrefs`},{name:`literal`,value:`'amount'`}],raw:`Omit<PackPrefs, 'amount'>`},name:`pack`},{type:{name:`intersection`,raw:`Edible & {
  chosen?: true;
  unlinked?: true;
  whole?: true;
}`,elements:[{name:`Edible`},{name:`signature`,type:`object`,raw:`{
  chosen?: true;
  unlinked?: true;
  whole?: true;
}`,signature:{properties:[{key:`chosen`,value:{name:`literal`,value:`true`,required:!1}},{key:`unlinked`,value:{name:`literal`,value:`true`,required:!1}},{key:`whole`,value:{name:`literal`,value:`true`,required:!1}}]}}]},name:`edible`},{type:{name:`Partial`,elements:[{name:`Record`,elements:[{name:`MicroKey`},{name:`number`}],raw:`Record<MicroKey, number>`}],raw:`Partial<Record<MicroKey, number>>`},name:`micros100`}],return:{name:`void`}}},description:"«Done» with a non-empty name and a valid weight; `replaced` after «Replace»; `amount` and the typed `pack` with a product."},onDelete:{required:!0,tsType:{name:`signature`,type:`function`,raw:`() => void`,signature:{arguments:[],return:{name:`void`}}},description:``},onClose:{required:!0,tsType:{name:`signature`,type:`function`,raw:`() => void`,signature:{arguments:[],return:{name:`void`}}},description:`Close button, Esc, scrim, swipe down: the draft is dropped.`},amountTitle:{required:!1,tsType:{name:`string`},description:`«How much you used» in a recipe; «How much you ate» by default.`},edibleTitle:{required:!1,tsType:{name:`string`},description:`The edible block's label, «Goes into the recipe» in a recipe.`},deleteLabel:{required:!1,tsType:{name:`string`},description:`«Remove from list» in a review list, «Delete part»; «Delete» by default.`},title:{required:!1,tsType:{name:`string`},description:`«Ingredient» in a recipe, «Part of a dish»; «Dish» by default.`},find:{required:!1,tsType:{name:`signature`,type:`object`,raw:`{
  foods?: SearchFoods;
  history?: (q: string) => Promise<HistoryDish[]>;
  products: Product[];
  recipes: Recipe[];
}`,signature:{properties:[{key:`foods`,value:{name:`signature`,type:`function`,raw:`(
  q: string,
  offset: number,
  signal: AbortSignal,
) => Promise<FoodSearchResponse>`,signature:{arguments:[{type:{name:`string`},name:`q`},{type:{name:`number`},name:`offset`},{type:{name:`AbortSignal`},name:`signal`}],return:{name:`Promise`,elements:[{name:`FoodSearchResponse`}],raw:`Promise<FoodSearchResponse>`}},required:!1}},{key:`history`,value:{name:`signature`,type:`function`,raw:`(q: string) => Promise<HistoryDish[]>`,signature:{arguments:[{type:{name:`string`},name:`q`}],return:{name:`Promise`,elements:[{name:`Array`,elements:[{name:`intersection`,raw:`Nutrients & {
  name: string;
  grams: number;
  unit?: DishUnit;
  eatenAt: string;
  /** Logged from the food database (ADR-0042 §5). */
  foodId?: string;
  /** A dish with parts, as it was logged (ADR-0084 §9). */
  parts?: MealItem[];
}`,elements:[{name:`Nutrients`},{name:`signature`,type:`object`,raw:`{
  name: string;
  grams: number;
  unit?: DishUnit;
  eatenAt: string;
  /** Logged from the food database (ADR-0042 §5). */
  foodId?: string;
  /** A dish with parts, as it was logged (ADR-0084 §9). */
  parts?: MealItem[];
}`,signature:{properties:[{key:`name`,value:{name:`string`,required:!0}},{key:`grams`,value:{name:`number`,required:!0}},{key:`unit`,value:{name:`DishUnit`,required:!1}},{key:`eatenAt`,value:{name:`string`,required:!0}},{key:`foodId`,value:{name:`string`,required:!1},description:`Logged from the food database (ADR-0042 §5).`},{key:`parts`,value:{name:`Array`,elements:[{name:`MealItem`}],raw:`MealItem[]`,required:!1},description:`A dish with parts, as it was logged (ADR-0084 §9).`}]}}]}],raw:`HistoryDish[]`}],raw:`Promise<HistoryDish[]>`}},required:!1}},{key:`products`,value:{name:`Array`,elements:[{name:`Product`}],raw:`Product[]`,required:!0}},{key:`recipes`,value:{name:`Array`,elements:[{name:`Recipe`}],raw:`Recipe[]`,required:!0}}]}},description:`Set: «Find in database» by the name replaces the dish, the weight stays (OCT-587 4.1).`},revert:{required:!1,tsType:{name:`signature`,type:`object`,raw:`{ kcal: number; onRevert: () => void }`,signature:{properties:[{key:`kcal`,value:{name:`number`,required:!0}},{key:`onRevert`,value:{name:`signature`,type:`function`,raw:`() => void`,signature:{arguments:[],return:{name:`void`}},required:!0}}]}},description:`Replaced before and not saved yet: «Undo» puts the dish back as it was (OCT-587 4.3).`},microsSource:{required:!1,tsType:{name:`string`},description:`The micros module is on: the dish's source, for its micros block (ADR-0053 §8); none: no block.`},packMicros:{required:!1,tsType:{name:`signature`,type:`object`,raw:`{ read?: (file: File) => Promise<PackResult> }`,signature:{properties:[{key:`read`,value:{name:`signature`,type:`function`,raw:`(file: File) => Promise<PackResult>`,signature:{arguments:[{type:{name:`File`},name:`file`}],return:{name:`Promise`,elements:[{name:`union`,raw:`PackRead | { limit: AiLimitKey } | null | undefined`,elements:[{name:`signature`,type:`object`,raw:`{ micros: Micros; grams: number }`,signature:{properties:[{key:`micros`,value:{name:`Micros`,required:!0}},{key:`grams`,value:{name:`number`,required:!0}}]}},{name:`signature`,type:`object`,raw:`{ limit: AiLimitKey }`,signature:{properties:[{key:`limit`,value:{name:`NonNullable`,elements:[{name:`ReturnType`,elements:[{name:`aiLimitKey`}],raw:`ReturnType<typeof aiLimitKey>`}],raw:`NonNullable<ReturnType<typeof aiLimitKey>>`,required:!0}}]}},{name:`null`},{name:`undefined`}]}],raw:`Promise<PackResult>`}},required:!1}}]}},description:"Set with `microsSource`: «From the package» is offered (ADR-0064 §6); `read`: AI with photos is ready."},onSplit:{required:!1,tsType:{name:`signature`,type:`function`,raw:`() => void`,signature:{arguments:[],return:{name:`void`}}},description:`A dish of a saved meal: «Split this dish» applies the sheet as «Done» does, then calls this.`},splitDisabled:{required:!1,tsType:{name:`boolean`},description:``,defaultValue:{value:`false`,computed:!1}},splitQuiet:{required:!1,tsType:{name:`boolean`},description:`Not in the accent colour: the meal came from another person (OCT-1534 §3).`,defaultValue:{value:`false`,computed:!1}},splitLabel:{required:!1,tsType:{name:`string`},description:`«Split this part» for a part of a dish; «Split this dish» by default.`}}}})))()}export{I as n,M as t};