import{n as e}from"./rolldown-runtime-sJBDdmOt.js";import{t}from"./react-DlPsW1c0.js";import{_r as n,at as r,ct as i,kr as a,l as o,mi as s,n as c,ut as ee,zr as l}from"./dist-BPEE7Jxc.js";import{i as u,r as d}from"./i18n-CERjk9EP.js";import{t as f}from"./jsx-runtime-MKhVqBIO.js";import{n as p,t as m}from"./Field-SgfgfVL4.js";import{n as h,t as te}from"./info-CIsPC-kl.js";import{n as g,t as ne}from"./search-CfcSeMG8.js";import{n as re,t as ie}from"./undo-2-B2tQ_5QP.js";import{n as ae,t as _}from"./x-DDag5CR1.js";import{t as oe}from"./react-dom-B2lTHb2f.js";import{n as se,t as v}from"./Button-EfFqPAOm.js";import{n as y,t as b}from"./Sheet-B0zHhJ98.js";import{r as x,t as S}from"./weightUnits-T2lza8KE.js";import{n as C,t as ce}from"./WeightStepper-B-nanjv2.js";import{i as w,n as le,r as ue,t as de}from"./EdibleBlock-B1ROuDMs.js";import{n as T,r as E}from"./ManualDishSheet-BypHMyLz.js";import{c as fe,l as D,n as O,t as pe}from"./AmountPicker-VqSPN750.js";import{n as k,t as me}from"./AltBarcodeHint-yxAgYnIz.js";import{n as he,t as ge}from"./DishMicros-B-CO8qRX.js";import{n as A,t as _e}from"./DishSourceBlock-DIUewfAV.js";function j({name:e,grams:t,unit:r,units:i,foods:a,history:o,products:c,recipes:ee,onPick:l,onClose:d}){let{t:f}=u(),p=x(i,r),[h,g]=(0,M.useState)(e);return(0,N.jsx)(b,{open:!0,onClose:d,title:f(`edit.dish.replace.title`),children:(0,N.jsxs)(`div`,{className:`manual-dish`,children:[(0,N.jsx)(m,{label:f(`manual_dish.search.label`),type:`search`,maxLength:80,value:h,onFocus:e=>e.currentTarget.select(),onChange:e=>g(e.target.value),autoComplete:`off`,action:h&&(0,N.jsx)(`button`,{type:`button`,className:`field__action`,"aria-label":f(`manual_dish.search.clear`),onClick:()=>g(``),children:(0,N.jsx)(_,{"aria-hidden":`true`})})}),(0,N.jsxs)(`p`,{className:`food-search__note`,children:[(0,N.jsx)(te,{"aria-hidden":`true`}),f(`edit.dish.replace.note`,{w:p.text(t)})]}),(0,N.jsx)(T,{query:h,units:i,grams:t,recipes:ee,products:c.filter(e=>e.savedAt&&e.kcal100!=null),history:o,foods:a,onRecipe:e=>l({name:e.name,unit:`g`,...n(e),source:`recipe`,recipeId:e.id}),onHistory:e=>l({name:e.name,unit:e.unit??`g`,...P(e,e.grams),...e.micros&&{micros:s(e.micros,t=>t*100/e.grams)},...e.foodId?{source:`food`,foodId:e.foodId}:{source:`manual`}}),onProduct:e=>l({name:e.name??e.brand??e.code,unit:e.per??`g`,kcal:e.kcal100,proteinG:e.protein100??0,fatG:e.fat100??0,carbsG:e.carbs100??0,source:`barcode`,barcode:e.code,...e.micros&&{micros:e.micros}}),onFood:e=>l({name:e.name,unit:e.per,kcal:e.kcal100,proteinG:e.protein100,fatG:e.fat100,carbsG:e.carbs100,source:`food`,foodId:e.id,...e.micros100&&{micros:e.micros100}})})]})})}var M,N,P;function F(){return(F=e((()=>{M=t(),h(),ae(),c(),d(),p(),y(),S(),E(),N=f(),P=(e,t)=>({kcal:e.kcal*100/t,proteinG:e.proteinG*100/t,fatG:e.fatG*100/t,carbsG:e.carbsG*100/t}),j.__docgenInfo={description:`Sheet «Replace the dish» (OCT-587 4.2): the manual search with the dish's name.`,methods:[],displayName:`ReplaceDishSheet`,props:{foods:{required:!1,tsType:{name:`signature`,type:`function`,raw:`(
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
}`,signature:{properties:[{key:`name`,value:{name:`string`,required:!0}},{key:`unit`,value:{name:`DishUnit`,required:!0}},{key:`source`,value:{name:`DishItemInput['source']`,raw:`DishItemInput['source']`,required:!0}},{key:`foodId`,value:{name:`string`,required:!1}},{key:`barcode`,value:{name:`string`,required:!1}},{key:`recipeId`,value:{name:`number`,required:!1}}]}}]},name:`swap`}],return:{name:`void`}}},description:`A row tapped: the dish is replaced at once, no amount sheet (OCT-587 4.2).`},onClose:{required:!0,tsType:{name:`signature`,type:`function`,raw:`() => void`,signature:{arguments:[],return:{name:`void`}}},description:``}}}})))()}function I({original:e,grams:t,units:n,source:s,alt:c,lookup:d,product:f,amount:p,edible:h,onDone:te,onDelete:g,onClose:re,amountTitle:ae,edibleTitle:_,deleteLabel:oe,title:se,find:y,revert:S,microsSource:C}){let{t:w,num:T}=u(),[E,D]=(0,L.useState)(e.name),[O,k]=(0,L.useState)(t>=l.min&&t<=l.max?t:null),[he,A]=(0,L.useState)(!1),M=(0,L.useRef)(null),[N,P]=(0,L.useState)(),[F,I]=(0,L.useState)(!1),[B,ye]=(0,L.useState)(),[V,be]=(0,L.useState)(f),[xe,Se]=(0,L.useState)(p??{mode:`weight`,value:t}),[Ce,we]=(0,L.useState)({}),[H,U]=(0,L.useState)(h),W=V&&{...V,...Ce},[G,K]=(0,L.useState)(c&&{kind:`offer`,code:c.code,...c.product?.kcal100!=null&&{product:{name:r(c.product,c.product.kcal100,e.name).name,kcal100:c.product.kcal100,mine:c.from===`mine`}}}),q=B?{...B,grams:100}:N?.dish??e,J=V?.per??q.unit??`g`,Y=x(n,J),X=w(J===`ml`?`edit.weight.label_ml`:`edit.weight.label`,{dish:E.trim()||q.name}),Te=J===`ml`&&(N?.dish||s&&s.kind!==`code`),Z=a(q,O??t),Ee=(t,n)=>{if(n.product?.kcal100==null||!n.from)return!1;let a={...r(n.product,n.product.kcal100,e.name),from:n.from};P({barcode:t,dish:a}),U(void 0),D(a.name),A(!1),be(n.product),we({});let o=ee(n.product);return Se(o),k(fe(n.product)?i(n.product,o):a.grams),!0},De=async()=>{if(!c||G?.kind!==`offer`)return;let e=s?.kind===`code`;if(Ee(c.code,{product:c.product,from:c.from??null}))return K({kind:`result`,result:{product:c.product,from:c.from,off:`found`},ai:e});P({barcode:c.code}),K({kind:`searching`,code:c.code});let t;try{t=d?await d(c.code):{product:null,from:null,off:`down`}}catch{t={product:null,from:null,off:`down`}}Ee(c.code,t),K({kind:`result`,result:t,ai:e})},Q=N?.dish?null:s?.servingG,Oe=()=>{let e=E.trim();if(!e)return(0,R.flushSync)(()=>A(!0)),M.current?.focus();O!==null&&te(e,O,B?{swap:B}:N,V&&xe,V&&Ce,H)},ke=e=>{I(!1),ye(e),D(e.name),A(!1),U(void 0),k(O??t)},Ae=()=>{ye(void 0),D(e.name),U(h)},$=B?a(e,O??t).kcal:S?.kcal;return F&&y?(0,z.jsx)(j,{...y,name:E.trim()||e.name,grams:O??t,unit:J,units:n,onPick:ke,onClose:()=>I(!1)}):(0,z.jsx)(b,{open:!0,onClose:re,title:se??w(`edit.dish.title`),footer:(0,z.jsxs)(z.Fragment,{children:[(0,z.jsx)(v,{onClick:Oe,children:w(`edit.dish.done`)}),(0,z.jsx)(v,{variant:`danger-plain`,onClick:g,children:oe??w(`edit.dish.delete`)})]}),children:(0,z.jsxs)(`div`,{className:`dish-sheet`,children:[(0,z.jsx)(m,{ref:M,label:w(`edit.dish.name`),value:E,hint:w(`edit.dish.name_hint`),error:he?w(`edit.dish.name_err`):void 0,onChange:e=>{D(e.target.value),A(!1)},action:y&&!B&&!N&&!S&&(0,z.jsxs)(v,{variant:`tonal`,small:!0,onClick:()=>I(!0),children:[(0,z.jsx)(ne,{"aria-hidden":`true`}),w(`edit.dish.find`)]})}),H&&!H.unlinked&&!W?(0,z.jsx)(de,{edible:H,title:_,name:E.trim()||q.name,units:n,onChange:(e,t)=>{U(e),k(t)}}):W?(0,z.jsx)(pe,{title:ae,product:W,amount:xe,grams:O,units:n,label:X,onChange:(e,t)=>{Se(e),k(t)},onPack:e=>we(t=>({...t,...e}))},W.code):H?(0,z.jsxs)(`div`,{className:`amount__head`,children:[(0,z.jsx)(`span`,{className:`amount__label`,children:w(`edit.edible.weight`)}),(0,z.jsx)(`div`,{className:`portion__grams`,children:(0,z.jsx)(ce,{grams:O,units:n,unit:J,label:X,onChange:k})})]}):(0,z.jsx)(ce,{grams:O,units:n,unit:J,label:X,onChange:k}),H?.unlinked&&!W&&(0,z.jsxs)(`p`,{className:`dish-sheet__serving dish-sheet__manual`,children:[w(`edit.edible.manual`,{gross:Y.text(H.grossG),kind:H.whole?w(`edit.edible.whole`):w(`edit.edible.gross_kind.${o(H.key)}`)}),` `,(0,z.jsx)(v,{variant:`plain`,small:!0,"aria-label":w(`edit.edible.relink_label`,{dish:E.trim()||q.name}),onClick:()=>{let e={...H,unlinked:void 0};U(e),k(ue(e))},children:w(`edit.edible.relink`)})]}),Te&&(0,z.jsx)(`p`,{className:`dish-sheet__serving`,children:w(`edit.dish.unit_from_pack`)}),Q&&!V&&(0,z.jsx)(`p`,{className:`dish-sheet__serving`,children:w(`edit.dish.serving`,{weight:Y.text(Q)})}),(0,z.jsxs)(`p`,{className:`dish-sheet__numbers tabular-nums`,"aria-live":`polite`,children:[(0,z.jsx)(`span`,{className:`dish-sheet__kcal`,children:w(`meal.kcal`,{n:T(Z.kcal)})}),` `,w(`edit.macros`,{p:T(Z.proteinG),f:T(Z.fatG),c:T(Z.carbsG)})]}),H&&!H.unlinked&&!W&&(0,z.jsx)(le,{edible:H,original:q}),$!==void 0&&(0,z.jsxs)(`div`,{className:`dish-sheet__swap tabular-nums`,role:`status`,children:[(0,z.jsx)(`span`,{"aria-hidden":`true`,children:ve(w(`edit.dish.replaced`,{old:`\0`,new:T(Math.round(Z.kcal)),w:Y.text(O??t)}),T(Math.round($)))}),(0,z.jsx)(`span`,{className:`dish-sheet__sr`,children:w(`edit.dish.replaced_sr`,{old:T(Math.round($)),new:T(Math.round(Z.kcal)),w:Y.text(O??t)})}),(0,z.jsxs)(v,{variant:`plain`,small:!0,onClick:B?Ae:S?.onRevert,children:[(0,z.jsx)(ie,{"aria-hidden":`true`}),w(`edit.dish.undo`)]})]}),s&&!B&&(0,z.jsx)(_e,{kind:N?.dish?N.dish.from===`mine`?`mine`:`barcode`:s.kind,code:N?.barcode??s.code,original:q,savedAt:N?.dish?void 0:s.savedAt}),G&&!B&&(0,z.jsx)(me,{state:G,onReplace:()=>void De()}),C&&(0,z.jsx)(ge,{micros:Z.micros,source:B?B.source:N?.dish?`barcode`:C,amount:Y.text(O??t)})]})})}function ve(e,t){let[n,r]=e.split(`\0`);return(0,z.jsxs)(z.Fragment,{children:[n,(0,z.jsx)(`del`,{children:t}),r]})}var L,R,z;function B(){return(B=e((()=>{L=t(),g(),re(),R=oe(),c(),d(),k(),O(),D(),se(),he(),A(),w(),S(),p(),F(),y(),C(),z=f(),I.__docgenInfo={description:`Sheet «Dish» (OCT-16 4.4): rename, weight with live numbers, delete. The screen mounts it while open.`,methods:[],displayName:`DishSheet`,props:{original:{required:!0,tsType:{name:`intersection`,raw:`Nutrients & { name: string; grams: number; unit?: DishUnit }`,elements:[{name:`Nutrients`},{name:`signature`,type:`object`,raw:`{ name: string; grams: number; unit?: DishUnit }`,signature:{properties:[{key:`name`,value:{name:`string`,required:!0}},{key:`grams`,value:{name:`number`,required:!0}},{key:`unit`,value:{name:`DishUnit`,required:!1}}]}}]},description:"Values every recalculation starts from (AC-3.2); `name` is the current name."},grams:{required:!0,tsType:{name:`number`},description:`Current weight on the screen.`},units:{required:!0,tsType:{name:`Units`},description:``},source:{required:!1,tsType:{name:`signature`,type:`object`,raw:`{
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