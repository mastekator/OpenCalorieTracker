import{n as e}from"./rolldown-runtime-sJBDdmOt.js";import{t}from"./react-DlPsW1c0.js";import{Jr as n,Zn as r,it as i,l as a,lr as o,n as s,ot as ee,tt as c,yr as l}from"./dist-ramiNyi6.js";import{i as te,r as u}from"./i18n-B9nFmsuB.js";import{t as d}from"./jsx-runtime-MKhVqBIO.js";import{n as f,t as p}from"./Field-CpreUsBM.js";import{n as m,t as ne}from"./info-CIsPC-kl.js";import{n as h,t as re}from"./search-CfcSeMG8.js";import{n as ie,t as ae}from"./undo-2-B2tQ_5QP.js";import{n as oe,t as se}from"./x-DDag5CR1.js";import{t as g}from"./react-dom-B2lTHb2f.js";import{n as ce,t as _}from"./Button-EfFqPAOm.js";import{n as v,t as y}from"./Sheet-CSnk2fTp.js";import{r as b,t as x}from"./weightUnits-AHZBSUah.js";import{n as S,t as le}from"./WeightStepper-DBmyFwIV.js";import{i as C,n as ue,r as de,t as fe}from"./EdibleBlock-DtloOV6x.js";import{c as pe,l as w,n as T,t as me}from"./AmountPicker-BS7CorGE.js";import{n as E,t as he}from"./AltBarcodeHint-BccGSDsh.js";import{n as D,t as ge}from"./DishMicros-toUvrePq.js";import{n as O,t as _e}from"./DishSourceBlock-D7osRKb3.js";import{n as k,r as A}from"./ManualDishSheet-DmS1j9jz.js";function j({name:e,grams:t,unit:i,units:a,foods:o,history:s,products:ee,recipes:c,onPick:l,onClose:u}){let{t:d}=te(),f=b(a,i),[m,h]=(0,M.useState)(e);return(0,N.jsx)(y,{open:!0,onClose:u,title:d(`edit.dish.replace.title`),children:(0,N.jsxs)(`div`,{className:`manual-dish`,children:[(0,N.jsx)(p,{label:d(`manual_dish.search.label`),type:`search`,maxLength:80,value:m,onFocus:e=>e.currentTarget.select(),onChange:e=>h(e.target.value),autoComplete:`off`,action:m&&(0,N.jsx)(`button`,{type:`button`,className:`field__action`,"aria-label":d(`manual_dish.search.clear`),onClick:()=>h(``),children:(0,N.jsx)(se,{"aria-hidden":`true`})})}),(0,N.jsxs)(`p`,{className:`food-search__note`,children:[(0,N.jsx)(ne,{"aria-hidden":`true`}),d(`edit.dish.replace.note`,{w:f.text(t)})]}),(0,N.jsx)(k,{query:m,units:a,grams:t,recipes:c,products:ee.filter(e=>e.savedAt&&e.kcal100!=null),history:s,foods:o,onRecipe:e=>l({name:e.name,unit:`g`,...r(e),source:`recipe`,recipeId:e.id}),onHistory:e=>l({name:e.name,unit:e.unit??`g`,...P(e,e.grams),...e.micros&&{micros:n(e.micros,t=>t*100/e.grams)},...e.foodId?{source:`food`,foodId:e.foodId}:{source:`manual`}}),onProduct:e=>l({name:e.name??e.brand??e.code,unit:e.per??`g`,kcal:e.kcal100,proteinG:e.protein100??0,fatG:e.fat100??0,carbsG:e.carbs100??0,source:`barcode`,barcode:e.code,...e.micros&&{micros:e.micros}}),onFood:e=>l({name:e.name,unit:e.per,kcal:e.kcal100,proteinG:e.protein100,fatG:e.fat100,carbsG:e.carbs100,source:`food`,foodId:e.id,...e.micros100&&{micros:e.micros100}})})]})})}var M,N,P;function F(){return(F=e((()=>{M=t(),m(),oe(),s(),u(),f(),v(),x(),A(),N=d(),P=(e,t)=>({kcal:e.kcal*100/t,proteinG:e.proteinG*100/t,fatG:e.fatG*100/t,carbsG:e.carbsG*100/t}),j.__docgenInfo={description:`Sheet «Replace the dish» (OCT-587 4.2): the manual search with the dish's name.`,methods:[],displayName:`ReplaceDishSheet`,props:{foods:{required:!1,tsType:{name:`signature`,type:`function`,raw:`(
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
}`,signature:{properties:[{key:`name`,value:{name:`string`,required:!0}},{key:`unit`,value:{name:`DishUnit`,required:!0}},{key:`source`,value:{name:`DishItemInput['source']`,raw:`DishItemInput['source']`,required:!0}},{key:`foodId`,value:{name:`string`,required:!1}},{key:`barcode`,value:{name:`string`,required:!1}},{key:`recipeId`,value:{name:`number`,required:!1}}]}}]},name:`swap`}],return:{name:`void`}}},description:`A row tapped: the dish is replaced at once, no amount sheet (OCT-587 4.2).`},onClose:{required:!0,tsType:{name:`signature`,type:`function`,raw:`() => void`,signature:{arguments:[],return:{name:`void`}}},description:``}}}})))()}function I({original:e,grams:t,units:n,source:r,alt:s,lookup:u,product:d,amount:f,edible:m,onDone:ne,onDelete:h,onClose:ie,amountTitle:oe,edibleTitle:se,deleteLabel:g,title:ce,find:v,revert:x,microsSource:S}){let{t:C,num:w}=te(),[T,E]=(0,L.useState)(e.name),[D,O]=(0,L.useState)(t>=l.min&&t<=l.max?t:null),[k,A]=(0,L.useState)(!1),M=(0,L.useRef)(null),[N,P]=(0,L.useState)(),[F,I]=(0,L.useState)(!1),[B,V]=(0,L.useState)(),[H,ye]=(0,L.useState)(d),[be,xe]=(0,L.useState)(f??{mode:`weight`,value:t}),[Se,Ce]=(0,L.useState)({}),[U,W]=(0,L.useState)(m),G=H&&{...H,...Se},[K,q]=(0,L.useState)(s&&{kind:`offer`,code:s.code,...s.product?.kcal100!=null&&{product:{name:c(s.product,s.product.kcal100,e.name).name,kcal100:s.product.kcal100,mine:s.from===`mine`}}}),J=B?{...B,grams:100}:N?.dish??e,Y=H?.per??J.unit??`g`,X=b(n,Y),Z=C(Y===`ml`?`edit.weight.label_ml`:`edit.weight.label`,{dish:T.trim()||J.name}),we=Y===`ml`&&(N?.dish||r&&r.kind!==`code`),Q=o(J,D??t),Te=(t,n)=>{if(n.product?.kcal100==null||!n.from)return!1;let r={...c(n.product,n.product.kcal100,e.name),from:n.from};P({barcode:t,dish:r}),W(void 0),E(r.name),A(!1),ye(n.product),Ce({});let a=ee(n.product);return xe(a),O(pe(n.product)?i(n.product,a):r.grams),!0},Ee=async()=>{if(!s||K?.kind!==`offer`)return;let e=r?.kind===`code`;if(Te(s.code,{product:s.product,from:s.from??null}))return q({kind:`result`,result:{product:s.product,from:s.from,off:`found`},ai:e});P({barcode:s.code}),q({kind:`searching`,code:s.code});let t;try{t=u?await u(s.code):{product:null,from:null,off:`down`}}catch{t={product:null,from:null,off:`down`}}Te(s.code,t),q({kind:`result`,result:t,ai:e})},De=N?.dish?null:r?.servingG,Oe=()=>{let e=T.trim();if(!e)return(0,R.flushSync)(()=>A(!0)),M.current?.focus();D!==null&&ne(e,D,B?{swap:B}:N,H&&be,H&&Se,U)},ke=e=>{I(!1),V(e),E(e.name),A(!1),W(void 0),O(D??t)},Ae=()=>{V(void 0),E(e.name),W(m)},$=B?o(e,D??t).kcal:x?.kcal;return F&&v?(0,z.jsx)(j,{...v,name:T.trim()||e.name,grams:D??t,unit:Y,units:n,onPick:ke,onClose:()=>I(!1)}):(0,z.jsx)(y,{open:!0,onClose:ie,title:ce??C(`edit.dish.title`),footer:(0,z.jsxs)(z.Fragment,{children:[(0,z.jsx)(_,{onClick:Oe,children:C(`edit.dish.done`)}),(0,z.jsx)(_,{variant:`danger-plain`,onClick:h,children:g??C(`edit.dish.delete`)})]}),children:(0,z.jsxs)(`div`,{className:`dish-sheet`,children:[(0,z.jsx)(p,{ref:M,label:C(`edit.dish.name`),value:T,hint:C(`edit.dish.name_hint`),error:k?C(`edit.dish.name_err`):void 0,onChange:e=>{E(e.target.value),A(!1)},action:v&&!B&&!N&&!x&&(0,z.jsxs)(_,{variant:`tonal`,small:!0,onClick:()=>I(!0),children:[(0,z.jsx)(re,{"aria-hidden":`true`}),C(`edit.dish.find`)]})}),U&&!U.unlinked&&!G?(0,z.jsx)(fe,{edible:U,title:se,name:T.trim()||J.name,units:n,onChange:(e,t)=>{W(e),O(t)}}):G?(0,z.jsx)(me,{title:oe,product:G,amount:be,grams:D,units:n,label:Z,onChange:(e,t)=>{xe(e),O(t)},onPack:e=>Ce(t=>({...t,...e}))},G.code):U?(0,z.jsxs)(`div`,{className:`amount__head`,children:[(0,z.jsx)(`span`,{className:`amount__label`,children:C(`edit.edible.weight`)}),(0,z.jsx)(`div`,{className:`portion__grams`,children:(0,z.jsx)(le,{grams:D,units:n,unit:Y,label:Z,onChange:O})})]}):(0,z.jsx)(le,{grams:D,units:n,unit:Y,label:Z,onChange:O}),U?.unlinked&&!G&&(0,z.jsxs)(`p`,{className:`dish-sheet__serving dish-sheet__manual`,children:[C(`edit.edible.manual`,{gross:X.text(U.grossG),kind:U.whole?C(`edit.edible.whole`):C(`edit.edible.gross_kind.${a(U.key)}`)}),` `,(0,z.jsx)(_,{variant:`plain`,small:!0,"aria-label":C(`edit.edible.relink_label`,{dish:T.trim()||J.name}),onClick:()=>{let e={...U,unlinked:void 0};W(e),O(de(e))},children:C(`edit.edible.relink`)})]}),we&&(0,z.jsx)(`p`,{className:`dish-sheet__serving`,children:C(`edit.dish.unit_from_pack`)}),De&&!H&&(0,z.jsx)(`p`,{className:`dish-sheet__serving`,children:C(`edit.dish.serving`,{weight:X.text(De)})}),(0,z.jsxs)(`p`,{className:`dish-sheet__numbers tabular-nums`,"aria-live":`polite`,children:[(0,z.jsx)(`span`,{className:`dish-sheet__kcal`,children:C(`meal.kcal`,{n:w(Q.kcal)})}),` `,C(`edit.macros`,{p:w(Q.proteinG),f:w(Q.fatG),c:w(Q.carbsG)})]}),U&&!U.unlinked&&!G&&(0,z.jsx)(ue,{edible:U,original:J}),$!==void 0&&(0,z.jsxs)(`div`,{className:`dish-sheet__swap tabular-nums`,role:`status`,children:[(0,z.jsx)(`span`,{"aria-hidden":`true`,children:ve(C(`edit.dish.replaced`,{old:`\0`,new:w(Math.round(Q.kcal)),w:X.text(D??t)}),w(Math.round($)))}),(0,z.jsx)(`span`,{className:`dish-sheet__sr`,children:C(`edit.dish.replaced_sr`,{old:w(Math.round($)),new:w(Math.round(Q.kcal)),w:X.text(D??t)})}),(0,z.jsxs)(_,{variant:`plain`,small:!0,onClick:B?Ae:x?.onRevert,children:[(0,z.jsx)(ae,{"aria-hidden":`true`}),C(`edit.dish.undo`)]})]}),r&&!B&&(0,z.jsx)(_e,{kind:N?.dish?N.dish.from===`mine`?`mine`:`barcode`:r.kind,code:N?.barcode??r.code,original:J,savedAt:N?.dish?void 0:r.savedAt}),K&&!B&&(0,z.jsx)(he,{state:K,onReplace:()=>void Ee()}),S&&(0,z.jsx)(ge,{micros:Q.micros,source:B?B.source:N?.dish?`barcode`:S,amount:X.text(D??t)})]})})}function ve(e,t){let[n,r]=e.split(`\0`);return(0,z.jsxs)(z.Fragment,{children:[n,(0,z.jsx)(`del`,{children:t}),r]})}var L,R,z;function B(){return(B=e((()=>{L=t(),h(),ie(),R=g(),s(),u(),E(),T(),w(),ce(),D(),O(),C(),x(),f(),F(),v(),S(),z=d(),I.__docgenInfo={description:`Sheet «Dish» (OCT-16 4.4): rename, weight with live numbers, delete. The screen mounts it while open.`,methods:[],displayName:`DishSheet`,props:{original:{required:!0,tsType:{name:`intersection`,raw:`Nutrients & { name: string; grams: number; unit?: DishUnit }`,elements:[{name:`Nutrients`},{name:`signature`,type:`object`,raw:`{ name: string; grams: number; unit?: DishUnit }`,signature:{properties:[{key:`name`,value:{name:`string`,required:!0}},{key:`grams`,value:{name:`number`,required:!0}},{key:`unit`,value:{name:`DishUnit`,required:!1}}]}}]},description:"Values every recalculation starts from (AC-3.2); `name` is the current name."},grams:{required:!0,tsType:{name:`number`},description:`Current weight on the screen.`},units:{required:!0,tsType:{name:`Units`},description:``},source:{required:!1,tsType:{name:`signature`,type:`object`,raw:`{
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
}`,signature:{properties:[{key:`chosen`,value:{name:`literal`,value:`true`,required:!1}},{key:`unlinked`,value:{name:`literal`,value:`true`,required:!1}},{key:`whole`,value:{name:`literal`,value:`true`,required:!1}}]}}]},name:`edible`}],return:{name:`void`}}},description:"«Done» with a non-empty name and a valid weight; `replaced` after «Replace»; `amount` and the typed `pack` with a product."},onDelete:{required:!0,tsType:{name:`signature`,type:`function`,raw:`() => void`,signature:{arguments:[],return:{name:`void`}}},description:``},onClose:{required:!0,tsType:{name:`signature`,type:`function`,raw:`() => void`,signature:{arguments:[],return:{name:`void`}}},description:`Close button, Esc, scrim, swipe down: the draft is dropped.`},amountTitle:{required:!1,tsType:{name:`string`},description:`«How much you used» in a recipe; «How much you ate» by default.`},edibleTitle:{required:!1,tsType:{name:`string`},description:`The edible block's label, «Goes into the recipe» in a recipe.`},deleteLabel:{required:!1,tsType:{name:`string`},description:`«Remove from list» in a review list; «Delete» by default.`},title:{required:!1,tsType:{name:`string`},description:`«Ingredient» in a recipe; «Dish» by default.`},find:{required:!1,tsType:{name:`signature`,type:`object`,raw:`{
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
}`,signature:{properties:[{key:`name`,value:{name:`string`,required:!0}},{key:`grams`,value:{name:`number`,required:!0}},{key:`unit`,value:{name:`DishUnit`,required:!1}},{key:`eatenAt`,value:{name:`string`,required:!0}},{key:`foodId`,value:{name:`string`,required:!1},description:`Logged from the food database (ADR-0042 §5).`}]}}]}],raw:`HistoryDish[]`}],raw:`Promise<HistoryDish[]>`}},required:!1}},{key:`products`,value:{name:`Array`,elements:[{name:`Product`}],raw:`Product[]`,required:!0}},{key:`recipes`,value:{name:`Array`,elements:[{name:`Recipe`}],raw:`Recipe[]`,required:!0}}]}},description:`Set: «Find in database» by the name replaces the dish, the weight stays (OCT-587 4.1).`},revert:{required:!1,tsType:{name:`signature`,type:`object`,raw:`{ kcal: number; onRevert: () => void }`,signature:{properties:[{key:`kcal`,value:{name:`number`,required:!0}},{key:`onRevert`,value:{name:`signature`,type:`function`,raw:`() => void`,signature:{arguments:[],return:{name:`void`}},required:!0}}]}},description:`Replaced before and not saved yet: «Undo» puts the dish back as it was (OCT-587 4.3).`},microsSource:{required:!1,tsType:{name:`string`},description:`The micros module is on: the dish's source, for its micros block (ADR-0053 §8); none: no block.`}}}})))()}export{B as n,I as t};