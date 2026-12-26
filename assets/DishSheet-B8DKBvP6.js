import{n as e}from"./rolldown-runtime-sJBDdmOt.js";import{t}from"./react-DlPsW1c0.js";import{Ci as n,Fi as r,Yi as i,ct as a,f as ee,ft as te,ja as o,mt as ne,n as s}from"./dist-BQ6eNh9w.js";import{a as re,i as ie,o as c,r as l}from"./i18n-DGn3XMuF.js";import{t as u}from"./jsx-runtime-MKhVqBIO.js";import{n as d,t as ae}from"./chart-pie-Bq3cJs0q.js";import{n as oe,t as se}from"./info-CIsPC-kl.js";import{n as ce,t as le}from"./search-CfcSeMG8.js";import{n as ue,t as de}from"./undo-2-B2tQ_5QP.js";import{n as fe,t as pe}from"./x-DDag5CR1.js";import{t as f}from"./react-dom-B2lTHb2f.js";import{n as p,t as m}from"./Button-EfFqPAOm.js";import{i as me,n as h}from"./Toast-DUeoNXOO.js";import{n as he,r as g,t as ge}from"./List-TZwJ6ed5.js";import{n as _,t as _e}from"./Sheet-C-Ra1YTj.js";import{n as v,t as y}from"./Field-D2kcmYRf.js";import{r as ve,t as b}from"./weightUnits-CtR67Nd_.js";import{a as ye,i as be,n as x,r as S,t as xe}from"./PackageMicrosForm-CMUV0Iry.js";import{n as C,t as Se}from"./DishMicros-B0OwWM7K.js";import{n as w,t as Ce}from"./WeightStepper-EzsBtyNA.js";import{i as T,n as we,r as Te,t as Ee}from"./EdibleBlock-Cs4L06nZ.js";import{n as E,r as D}from"./ManualDishSheet-CasN2C51.js";import{c as De,l as Oe,n as O,t as ke}from"./AmountPicker-CXLQQ1Ek.js";import{n as k,t as Ae}from"./AltBarcodeHint-CO9fWK1Z.js";import{n as A,t as je}from"./DishSourceBlock-ChH7sVU5.js";function Me({name:e,grams:t,unit:r,units:i,foods:a,history:ee,products:te,recipes:ne,onPick:s,onClose:re}){let{t:c}=ie(),l=ve(i,r),[u,d]=(0,j.useState)(e);return(0,M.jsx)(_e,{open:!0,onClose:re,title:c(`edit.dish.replace.title`),children:(0,M.jsxs)(`div`,{className:`manual-dish`,children:[(0,M.jsx)(y,{label:c(`manual_dish.search.label`),type:`search`,maxLength:80,value:u,onFocus:e=>e.currentTarget.select(),onChange:e=>d(e.target.value),autoComplete:`off`,action:u&&(0,M.jsx)(`button`,{type:`button`,className:`field__action`,"aria-label":c(`manual_dish.search.clear`),onClick:()=>d(``),children:(0,M.jsx)(pe,{"aria-hidden":`true`})})}),(0,M.jsxs)(`p`,{className:`food-search__note`,children:[(0,M.jsx)(se,{"aria-hidden":`true`}),c(`edit.dish.replace.note`,{w:l.text(t)})]}),(0,M.jsx)(E,{query:u,units:i,grams:t,recipes:ne,products:te.filter(e=>e.savedAt&&e.kcal100!=null),history:ee,foods:a,onRecipe:e=>s({name:e.name,unit:`g`,...n(e),source:`recipe`,recipeId:e.id}),onHistory:e=>s({name:e.name,unit:e.unit??`g`,...N(e,e.grams),...e.micros&&{micros:o(e.micros,t=>t*100/e.grams)},...e.foodId?{source:`food`,foodId:e.foodId}:{source:`manual`}}),onProduct:e=>s({name:e.name??e.brand??e.code,unit:e.per??`g`,kcal:e.kcal100,proteinG:e.protein100??0,fatG:e.fat100??0,carbsG:e.carbs100??0,source:`barcode`,barcode:e.code,...e.micros&&{micros:e.micros}}),onFood:e=>s({name:e.name,unit:e.per,kcal:e.kcal100,proteinG:e.protein100,fatG:e.fat100,carbsG:e.carbs100,source:`food`,foodId:e.id,...e.micros100&&{micros:e.micros100}})})]})})}var j,M,N;function P(){return(P=e((()=>{j=t(),oe(),fe(),s(),l(),v(),_(),b(),D(),M=u(),N=(e,t)=>({kcal:e.kcal*100/t,proteinG:e.proteinG*100/t,fatG:e.fatG*100/t,carbsG:e.carbsG*100/t}),Me.__docgenInfo={description:`Sheet «Replace the dish» (OCT-587 4.2): the manual search with the dish's name.`,methods:[],displayName:`ReplaceDishSheet`,props:{foods:{required:!1,tsType:{name:`signature`,type:`function`,raw:`(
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
}`,elements:[{name:`Nutrients`},{name:`signature`,type:`object`,raw:`{
  name: string;
  grams: number;
  unit?: DishUnit;
  eatenAt: string;
  /** Logged from the food database (ADR-0042 §5). */
  foodId?: string;
}`,signature:{properties:[{key:`name`,value:{name:`string`,required:!0}},{key:`grams`,value:{name:`number`,required:!0}},{key:`unit`,value:{name:`DishUnit`,required:!1}},{key:`eatenAt`,value:{name:`string`,required:!0}},{key:`foodId`,value:{name:`string`,required:!1},description:`Logged from the food database (ADR-0042 §5).`}]}}]}],raw:`HistoryDish[]`}],raw:`Promise<HistoryDish[]>`}}},description:``},products:{required:!0,tsType:{name:`Array`,elements:[{name:`Product`}],raw:`Product[]`},description:``},recipes:{required:!0,tsType:{name:`Array`,elements:[{name:`Recipe`}],raw:`Recipe[]`},description:``},name:{required:!0,tsType:{name:`string`},description:`The dish's name: the starting query.`},grams:{required:!0,tsType:{name:`number`},description:`The dish's weight: it stays, calories are shown for it.`},unit:{required:!1,tsType:{name:`DishUnit`},description:``},units:{required:!0,tsType:{name:`Units`},description:``},onPick:{required:!0,tsType:{name:`signature`,type:`function`,raw:`(swap: Swap) => void`,signature:{arguments:[{type:{name:`intersection`,raw:`Nutrients & {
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
}`,signature:{properties:[{key:`name`,value:{name:`string`,required:!0}},{key:`unit`,value:{name:`DishUnit`,required:!0}},{key:`source`,value:{name:`DishItemInput['source']`,raw:`DishItemInput['source']`,required:!0}},{key:`foodId`,value:{name:`string`,required:!1}},{key:`barcode`,value:{name:`string`,required:!1}},{key:`recipeId`,value:{name:`number`,required:!1}}]}}]},name:`swap`}],return:{name:`void`}}},description:`A row tapped: the dish is replaced at once, no amount sheet (OCT-587 4.2).`},onClose:{required:!0,tsType:{name:`signature`,type:`function`,raw:`() => void`,signature:{arguments:[],return:{name:`void`}}},description:``}}}})))()}function F({original:e,grams:t,units:n,source:o,alt:s,lookup:c,product:l,amount:u,edible:d,onDone:oe,onDelete:se,onClose:ce,amountTitle:ue,edibleTitle:fe,deleteLabel:pe,title:f,find:p,revert:h,microsSource:g,packMicros:_,onSplit:v,splitDisabled:b=!1}){let{t:x,num:S}=ie(),C=me(),[w,T]=(0,I.useState)(e.name),[E,D]=(0,I.useState)(t>=i.min&&t<=i.max?t:null),[Oe,O]=(0,I.useState)(!1),k=(0,I.useRef)(null),[A,j]=(0,I.useState)(),[M,N]=(0,I.useState)(!1),[P,F]=(0,I.useState)(),[z,Pe]=(0,I.useState)(l),[Fe,Ie]=(0,I.useState)(u??{mode:`weight`,value:t}),[Le,Re]=(0,I.useState)({}),[B,V]=(0,I.useState)(d),[ze,H]=(0,I.useState)(!1),[U,W]=(0,I.useState)({}),G=z&&{...z,...Le},[K,q]=(0,I.useState)(s&&{kind:`offer`,code:s.code,...s.product?.kcal100!=null&&{product:{name:a(s.product,s.product.kcal100,e.name).name,kcal100:s.product.kcal100,mine:s.from===`mine`}}}),J=P?{...P,grams:100}:A?.dish??e,Y=z?.per??J.unit??`g`,X=ve(n,Y),Z=x(Y===`ml`?`edit.weight.label_ml`:`edit.weight.label`,{dish:w.trim()||J.name}),Be=Y===`ml`&&(A?.dish||o&&o.kind!==`code`),Q=r(J,E??t),Ve=be(Q.micros,ye(U,E??t)),He=(t,n)=>{if(n.product?.kcal100==null||!n.from)return!1;let r={...a(n.product,n.product.kcal100,e.name),from:n.from};j({barcode:t,dish:r}),V(void 0),T(r.name),O(!1),Pe(n.product),Re({}),W({}),H(!1);let i=ne(n.product);return Ie(i),D(De(n.product)?te(n.product,i):r.grams),!0},Ue=async()=>{if(!s||K?.kind!==`offer`)return;let e=o?.kind===`code`;if(He(s.code,{product:s.product,from:s.from??null}))return q({kind:`result`,result:{product:s.product,from:s.from,off:`found`},ai:e});j({barcode:s.code}),W({}),q({kind:`searching`,code:s.code});let t;try{t=c?await c(s.code):{product:null,from:null,off:`down`}}catch{t={product:null,from:null,off:`down`}}He(s.code,t),q({kind:`result`,result:t,ai:e})},We=A?.dish?null:o?.servingG,Ge=()=>{let e=w.trim();return e?E!==null&&(oe(e,E,P?{swap:P}:A,z&&Fe,z&&Le,B,...Object.keys(U).length?[U]:[]),!0):((0,L.flushSync)(()=>O(!0)),k.current?.focus(),!1)},Ke=e=>{N(!1),F(e),T(e.name),O(!1),V(void 0),D(E??t)},qe=()=>{F(void 0),T(e.name),V(d)},$=P?r(e,E??t).kcal:h?.kcal,Je=A?.barcode??o?.code;return ze?(0,R.jsx)(xe,{product:`${w.trim()||J.name}${re}${X.text(E??t)}`,unit:Y,grams:E??t,micros:Ve,barcode:!!Je,read:_?.read,onBack:()=>H(!1),onSave:e=>{(0,L.flushSync)(()=>H(!1)),W(t=>({...t,...e})),C({text:x(Je?`micros.pack.saved_barcode`:`micros.pack.saved`)})}}):M&&p?(0,R.jsx)(Me,{...p,name:w.trim()||e.name,grams:E??t,unit:Y,units:n,onPick:Ke,onClose:()=>N(!1)}):(0,R.jsx)(_e,{open:!0,onClose:ce,title:f??x(`edit.dish.title`),footer:(0,R.jsxs)(R.Fragment,{children:[(0,R.jsx)(m,{onClick:Ge,children:x(`edit.dish.done`)}),(0,R.jsx)(m,{variant:`danger-plain`,onClick:se,children:pe??x(`edit.dish.delete`)})]}),children:(0,R.jsxs)(`div`,{className:`dish-sheet`,children:[(0,R.jsx)(y,{ref:k,label:x(`edit.dish.name`),value:w,hint:x(`edit.dish.name_hint`),error:Oe?x(`edit.dish.name_err`):void 0,onChange:e=>{T(e.target.value),O(!1)},action:p&&!P&&!A&&!h&&(0,R.jsxs)(m,{variant:`tonal`,small:!0,onClick:()=>N(!0),children:[(0,R.jsx)(le,{"aria-hidden":`true`}),x(`edit.dish.find`)]})}),B&&!B.unlinked&&!G?(0,R.jsx)(Ee,{edible:B,title:fe,name:w.trim()||J.name,units:n,onChange:(e,t)=>{V(e),D(t)}}):G?(0,R.jsx)(ke,{title:ue,product:G,amount:Fe,grams:E,units:n,label:Z,onChange:(e,t)=>{Ie(e),D(t)},onPack:e=>Re(t=>({...t,...e}))},G.code):B?(0,R.jsxs)(`div`,{className:`amount__head`,children:[(0,R.jsx)(`span`,{className:`amount__label`,children:x(`edit.edible.weight`)}),(0,R.jsx)(`div`,{className:`portion__grams`,children:(0,R.jsx)(Ce,{grams:E,units:n,unit:Y,label:Z,onChange:D})})]}):(0,R.jsx)(Ce,{grams:E,units:n,unit:Y,label:Z,onChange:D}),B?.unlinked&&!G&&(0,R.jsxs)(`p`,{className:`dish-sheet__serving dish-sheet__manual`,children:[x(`edit.edible.manual`,{gross:X.text(B.grossG),kind:B.whole?x(`edit.edible.whole`):x(`edit.edible.gross_kind.${ee(B.key)}`)}),` `,(0,R.jsx)(m,{variant:`plain`,small:!0,"aria-label":x(`edit.edible.relink_label`,{dish:w.trim()||J.name}),onClick:()=>{let e={...B,unlinked:void 0};V(e),D(Te(e))},children:x(`edit.edible.relink`)})]}),Be&&(0,R.jsx)(`p`,{className:`dish-sheet__serving`,children:x(`edit.dish.unit_from_pack`)}),We&&!z&&(0,R.jsx)(`p`,{className:`dish-sheet__serving`,children:x(`edit.dish.serving`,{weight:X.text(We)})}),(0,R.jsxs)(`p`,{className:`dish-sheet__numbers tabular-nums`,"aria-live":`polite`,children:[(0,R.jsx)(`span`,{className:`dish-sheet__kcal`,children:x(`meal.kcal`,{n:S(Q.kcal)})}),` `,x(`edit.macros`,{p:S(Q.proteinG),f:S(Q.fatG),c:S(Q.carbsG)})]}),B&&!B.unlinked&&!G&&(0,R.jsx)(we,{edible:B,original:J}),$!==void 0&&(0,R.jsxs)(`div`,{className:`dish-sheet__swap tabular-nums`,role:`status`,children:[(0,R.jsx)(`span`,{"aria-hidden":`true`,children:Ne(x(`edit.dish.replaced`,{old:`\0`,new:S(Math.round(Q.kcal)),w:X.text(E??t)}),S(Math.round($)))}),(0,R.jsx)(`span`,{className:`dish-sheet__sr`,children:x(`edit.dish.replaced_sr`,{old:S(Math.round($)),new:S(Math.round(Q.kcal)),w:X.text(E??t)})}),(0,R.jsxs)(m,{variant:`plain`,small:!0,onClick:P?qe:h?.onRevert,children:[(0,R.jsx)(de,{"aria-hidden":`true`}),x(`edit.dish.undo`)]})]}),o&&!P&&(0,R.jsx)(je,{kind:A?.dish?A.dish.from===`mine`?`mine`:`barcode`:o.kind,code:A?.barcode??o.code,original:J,savedAt:A?.dish?void 0:o.savedAt}),K&&!P&&(0,R.jsx)(Ae,{state:K,onReplace:()=>void Ue()}),g&&(0,R.jsx)(Se,{micros:Ve,source:P?P.source:A?.dish?`barcode`:g,amount:X.text(E??t),units:n,onPack:_&&!P?()=>H(!0):void 0}),v&&(0,R.jsx)(ge,{children:(0,R.jsx)(he,{accent:!0,chevron:!0,icon:(0,R.jsx)(ae,{}),disabled:b||E===null,onClick:()=>{!b&&E!==null&&Ge()&&v()},children:x(`split.dish`)})})]})})}function Ne(e,t){let[n,r]=e.split(`\0`);return(0,R.jsxs)(R.Fragment,{children:[n,(0,R.jsx)(`del`,{children:t}),r]})}var I,L,R;function z(){return(z=e((()=>{I=t(),d(),ce(),ue(),L=f(),s(),S(),l(),k(),O(),Oe(),p(),C(),g(),A(),T(),b(),v(),P(),x(),_(),h(),w(),c(),R=u(),F.__docgenInfo={description:`Sheet «Dish» (OCT-16 4.4): rename, weight with live numbers, delete. The screen mounts it while open.`,methods:[],displayName:`DishSheet`,props:{original:{required:!0,tsType:{name:`intersection`,raw:`Nutrients & { name: string; grams: number; unit?: DishUnit }`,elements:[{name:`Nutrients`},{name:`signature`,type:`object`,raw:`{ name: string; grams: number; unit?: DishUnit }`,signature:{properties:[{key:`name`,value:{name:`string`,required:!0}},{key:`grams`,value:{name:`number`,required:!0}},{key:`unit`,value:{name:`DishUnit`,required:!1}}]}}]},description:"Values every recalculation starts from (AC-3.2); `name` is the current name."},grams:{required:!0,tsType:{name:`number`},description:`Current weight on the screen.`},units:{required:!0,tsType:{name:`Units`},description:``},source:{required:!1,tsType:{name:`signature`,type:`object`,raw:`{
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
}`,signature:{properties:[{key:`chosen`,value:{name:`literal`,value:`true`,required:!1}},{key:`unlinked`,value:{name:`literal`,value:`true`,required:!1}},{key:`whole`,value:{name:`literal`,value:`true`,required:!1}}]}}]},name:`edible`},{type:{name:`Partial`,elements:[{name:`Record`,elements:[{name:`MicroKey`},{name:`number`}],raw:`Record<MicroKey, number>`}],raw:`Partial<Record<MicroKey, number>>`},name:`micros100`}],return:{name:`void`}}},description:"«Done» with a non-empty name and a valid weight; `replaced` after «Replace»; `amount` and the typed `pack` with a product."},onDelete:{required:!0,tsType:{name:`signature`,type:`function`,raw:`() => void`,signature:{arguments:[],return:{name:`void`}}},description:``},onClose:{required:!0,tsType:{name:`signature`,type:`function`,raw:`() => void`,signature:{arguments:[],return:{name:`void`}}},description:`Close button, Esc, scrim, swipe down: the draft is dropped.`},amountTitle:{required:!1,tsType:{name:`string`},description:`«How much you used» in a recipe; «How much you ate» by default.`},edibleTitle:{required:!1,tsType:{name:`string`},description:`The edible block's label, «Goes into the recipe» in a recipe.`},deleteLabel:{required:!1,tsType:{name:`string`},description:`«Remove from list» in a review list; «Delete» by default.`},title:{required:!1,tsType:{name:`string`},description:`«Ingredient» in a recipe; «Dish» by default.`},find:{required:!1,tsType:{name:`signature`,type:`object`,raw:`{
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
}`,elements:[{name:`Nutrients`},{name:`signature`,type:`object`,raw:`{
  name: string;
  grams: number;
  unit?: DishUnit;
  eatenAt: string;
  /** Logged from the food database (ADR-0042 §5). */
  foodId?: string;
}`,signature:{properties:[{key:`name`,value:{name:`string`,required:!0}},{key:`grams`,value:{name:`number`,required:!0}},{key:`unit`,value:{name:`DishUnit`,required:!1}},{key:`eatenAt`,value:{name:`string`,required:!0}},{key:`foodId`,value:{name:`string`,required:!1},description:`Logged from the food database (ADR-0042 §5).`}]}}]}],raw:`HistoryDish[]`}],raw:`Promise<HistoryDish[]>`}},required:!1}},{key:`products`,value:{name:`Array`,elements:[{name:`Product`}],raw:`Product[]`,required:!0}},{key:`recipes`,value:{name:`Array`,elements:[{name:`Recipe`}],raw:`Recipe[]`,required:!0}}]}},description:`Set: «Find in database» by the name replaces the dish, the weight stays (OCT-587 4.1).`},revert:{required:!1,tsType:{name:`signature`,type:`object`,raw:`{ kcal: number; onRevert: () => void }`,signature:{properties:[{key:`kcal`,value:{name:`number`,required:!0}},{key:`onRevert`,value:{name:`signature`,type:`function`,raw:`() => void`,signature:{arguments:[],return:{name:`void`}},required:!0}}]}},description:`Replaced before and not saved yet: «Undo» puts the dish back as it was (OCT-587 4.3).`},microsSource:{required:!1,tsType:{name:`string`},description:`The micros module is on: the dish's source, for its micros block (ADR-0053 §8); none: no block.`},packMicros:{required:!1,tsType:{name:`signature`,type:`object`,raw:`{ read?: (file: File) => Promise<PackResult> }`,signature:{properties:[{key:`read`,value:{name:`signature`,type:`function`,raw:`(file: File) => Promise<PackResult>`,signature:{arguments:[{type:{name:`File`},name:`file`}],return:{name:`Promise`,elements:[{name:`union`,raw:`PackRead | { limit: AiLimitKey } | null | undefined`,elements:[{name:`signature`,type:`object`,raw:`{ micros: Micros; grams: number }`,signature:{properties:[{key:`micros`,value:{name:`Micros`,required:!0}},{key:`grams`,value:{name:`number`,required:!0}}]}},{name:`signature`,type:`object`,raw:`{ limit: AiLimitKey }`,signature:{properties:[{key:`limit`,value:{name:`NonNullable`,elements:[{name:`ReturnType`,elements:[{name:`aiLimitKey`}],raw:`ReturnType<typeof aiLimitKey>`}],raw:`NonNullable<ReturnType<typeof aiLimitKey>>`,required:!0}}]}},{name:`null`},{name:`undefined`}]}],raw:`Promise<PackResult>`}},required:!1}}]}},description:"Set with `microsSource`: «From the package» is offered (ADR-0064 §6); `read`: AI with photos is ready."},onSplit:{required:!1,tsType:{name:`signature`,type:`function`,raw:`() => void`,signature:{arguments:[],return:{name:`void`}}},description:`A dish of a saved meal: «Split this dish» applies the sheet as «Done» does, then calls this.`},splitDisabled:{required:!1,tsType:{name:`boolean`},description:``,defaultValue:{value:`false`,computed:!1}}}}})))()}export{z as n,F as t};