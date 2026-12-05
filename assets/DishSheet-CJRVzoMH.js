import{n as e}from"./rolldown-runtime-sJBDdmOt.js";import{t}from"./react-DlPsW1c0.js";import{Q as n,Un as r,X as i,Zn as a,dr as o,n as s,q as c,s as l,tr as u}from"./dist-BoMUdc5J.js";import{i as ee,r as d}from"./i18n-B7G4CcU3.js";import{t as f}from"./jsx-runtime-MKhVqBIO.js";import{n as p,t as te}from"./Field-CXG41Co6.js";import{n as m,t as h}from"./info-CIsPC-kl.js";import{n as g,t as ne}from"./search-CfcSeMG8.js";import{n as _,t as re}from"./undo-2-B2tQ_5QP.js";import{n as ie,t as v}from"./x-DDag5CR1.js";import{t as ae}from"./react-dom-B2lTHb2f.js";import{n as oe,t as y}from"./Button-EfFqPAOm.js";import{n as b,t as se}from"./Sheet-CmPD53Zc.js";import{r as ce,t as x}from"./weightUnits-92XSbhjs.js";import{n as S,t as le}from"./WeightStepper-CDEzdk-0.js";import{c as ue,l as C,n as w,t as de}from"./AmountPicker-DxbiJECY.js";import{n as T,t as fe}from"./AltBarcodeHint-Cy8URaod.js";import{n as E,t as pe}from"./DishSourceBlock-DxgUbhD6.js";import{i as D,n as me,r as he,t as ge}from"./EdibleBlock-DLGxojv0.js";import{n as _e,r as O}from"./ManualDishSheet-D97vyHet.js";function ve({name:e,grams:t,unit:n,units:i,foods:a,history:o,products:s,recipes:c,onPick:l,onClose:u}){let{t:d}=ee(),f=ce(i,n),[p,m]=(0,k.useState)(e);return(0,A.jsx)(se,{open:!0,onClose:u,title:d(`edit.dish.replace.title`),children:(0,A.jsxs)(`div`,{className:`manual-dish`,children:[(0,A.jsx)(te,{label:d(`manual_dish.search.label`),type:`search`,maxLength:80,value:p,onFocus:e=>e.currentTarget.select(),onChange:e=>m(e.target.value),autoComplete:`off`,action:p&&(0,A.jsx)(`button`,{type:`button`,className:`field__action`,"aria-label":d(`manual_dish.search.clear`),onClick:()=>m(``),children:(0,A.jsx)(v,{"aria-hidden":`true`})})}),(0,A.jsxs)(`p`,{className:`food-search__note`,children:[(0,A.jsx)(h,{"aria-hidden":`true`}),d(`edit.dish.replace.note`,{w:f.text(t)})]}),(0,A.jsx)(_e,{query:p,units:i,grams:t,recipes:c,products:s.filter(e=>e.savedAt&&e.kcal100!=null),history:o,foods:a,onRecipe:e=>l({name:e.name,unit:`g`,...r(e),source:`recipe`,recipeId:e.id}),onHistory:e=>l({name:e.name,unit:e.unit??`g`,...j(e,e.grams),...e.foodId?{source:`food`,foodId:e.foodId}:{source:`manual`}}),onProduct:e=>l({name:e.name??e.brand??e.code,unit:e.per??`g`,kcal:e.kcal100,proteinG:e.protein100??0,fatG:e.fat100??0,carbsG:e.carbs100??0,source:`barcode`,barcode:e.code}),onFood:e=>l({name:e.name,unit:e.per,kcal:e.kcal100,proteinG:e.protein100,fatG:e.fat100,carbsG:e.carbs100,source:`food`,foodId:e.id})})]})})}var k,A,j;function M(){return(M=e((()=>{k=t(),m(),ie(),s(),d(),p(),b(),x(),O(),A=f(),j=(e,t)=>({kcal:e.kcal*100/t,proteinG:e.proteinG*100/t,fatG:e.fatG*100/t,carbsG:e.carbsG*100/t}),ve.__docgenInfo={description:`Sheet «Replace the dish» (OCT-587 4.2): the manual search with the dish's name.`,methods:[],displayName:`ReplaceDishSheet`,props:{foods:{required:!1,tsType:{name:`signature`,type:`function`,raw:`(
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
}`,signature:{properties:[{key:`name`,value:{name:`string`,required:!0}},{key:`unit`,value:{name:`DishUnit`,required:!0}},{key:`source`,value:{name:`DishItemInput['source']`,raw:`DishItemInput['source']`,required:!0}},{key:`foodId`,value:{name:`string`,required:!1}},{key:`barcode`,value:{name:`string`,required:!1}},{key:`recipeId`,value:{name:`number`,required:!1}}]}}]},name:`swap`}],return:{name:`void`}}},description:`A row tapped: the dish is replaced at once, no amount sheet (OCT-587 4.2).`},onClose:{required:!0,tsType:{name:`signature`,type:`function`,raw:`() => void`,signature:{arguments:[],return:{name:`void`}}},description:``}}}})))()}function N({original:e,grams:t,units:r,source:a,alt:s,lookup:d,product:f,amount:p,edible:m,onDone:h,onDelete:g,onClose:_,amountTitle:ie,edibleTitle:v,deleteLabel:ae,title:oe,find:b,revert:x}){let{t:S,num:C}=ee(),[w,T]=(0,P.useState)(e.name),[E,D]=(0,P.useState)(t>=o.min&&t<=o.max?t:null),[_e,O]=(0,P.useState)(!1),k=(0,P.useRef)(null),[A,j]=(0,P.useState)(),[M,N]=(0,P.useState)(!1),[I,L]=(0,P.useState)(),[R,xe]=(0,P.useState)(f),[z,B]=(0,P.useState)(p??{mode:`weight`,value:t}),[V,H]=(0,P.useState)({}),[U,W]=(0,P.useState)(m),G=R&&{...R,...V},[K,q]=(0,P.useState)(s&&{kind:`offer`,code:s.code,...s.product?.kcal100!=null&&{product:{name:c(s.product,s.product.kcal100,e.name).name,kcal100:s.product.kcal100,mine:s.from===`mine`}}}),J=I?{...I,grams:100}:A?.dish??e,Y=R?.per??J.unit??`g`,X=ce(r,Y),Z=S(Y===`ml`?`edit.weight.label_ml`:`edit.weight.label`,{dish:w.trim()||J.name}),Se=Y===`ml`&&(A?.dish||a&&a.kind!==`code`),Q=u(J,E??t),Ce=(t,r)=>{if(r.product?.kcal100==null||!r.from)return!1;let a={...c(r.product,r.product.kcal100,e.name),from:r.from};j({barcode:t,dish:a}),W(void 0),T(a.name),O(!1),xe(r.product),H({});let o=n(r.product);return B(o),D(ue(r.product)?i(r.product,o):a.grams),!0},we=async()=>{if(!s||K?.kind!==`offer`)return;let e=a?.kind===`code`;if(Ce(s.code,{product:s.product,from:s.from??null}))return q({kind:`result`,result:{product:s.product,from:s.from,off:`found`},ai:e});j({barcode:s.code}),q({kind:`searching`,code:s.code});let t;try{t=d?await d(s.code):{product:null,from:null,off:`down`}}catch{t={product:null,from:null,off:`down`}}Ce(s.code,t),q({kind:`result`,result:t,ai:e})},Te=A?.dish?null:a?.servingG,Ee=()=>{let e=w.trim();if(!e)return(0,be.flushSync)(()=>O(!0)),k.current?.focus();E!==null&&h(e,E,I?{swap:I}:A,R&&z,R&&V,U)},De=e=>{N(!1),L(e),T(e.name),O(!1),W(void 0),D(E??t)},Oe=()=>{L(void 0),T(e.name),W(m)},$=I?u(e,E??t).kcal:x?.kcal;return M&&b?(0,F.jsx)(ve,{...b,name:w.trim()||e.name,grams:E??t,unit:Y,units:r,onPick:De,onClose:()=>N(!1)}):(0,F.jsx)(se,{open:!0,onClose:_,title:oe??S(`edit.dish.title`),footer:(0,F.jsxs)(F.Fragment,{children:[(0,F.jsx)(y,{onClick:Ee,children:S(`edit.dish.done`)}),(0,F.jsx)(y,{variant:`danger-plain`,onClick:g,children:ae??S(`edit.dish.delete`)})]}),children:(0,F.jsxs)(`div`,{className:`dish-sheet`,children:[(0,F.jsx)(te,{ref:k,label:S(`edit.dish.name`),value:w,hint:S(`edit.dish.name_hint`),error:_e?S(`edit.dish.name_err`):void 0,onChange:e=>{T(e.target.value),O(!1)},action:b&&!I&&!A&&!x&&(0,F.jsxs)(y,{variant:`tonal`,small:!0,onClick:()=>N(!0),children:[(0,F.jsx)(ne,{"aria-hidden":`true`}),S(`edit.dish.find`)]})}),U&&!U.unlinked&&!G?(0,F.jsx)(ge,{edible:U,title:v,name:w.trim()||J.name,units:r,onChange:(e,t)=>{W(e),D(t)}}):G?(0,F.jsx)(de,{title:ie,product:G,amount:z,grams:E,units:r,label:Z,onChange:(e,t)=>{B(e),D(t)},onPack:e=>H(t=>({...t,...e}))},G.code):U?(0,F.jsxs)(`div`,{className:`amount__head`,children:[(0,F.jsx)(`span`,{className:`amount__label`,children:S(`edit.edible.weight`)}),(0,F.jsx)(`div`,{className:`portion__grams`,children:(0,F.jsx)(le,{grams:E,units:r,unit:Y,label:Z,onChange:D})})]}):(0,F.jsx)(le,{grams:E,units:r,unit:Y,label:Z,onChange:D}),U?.unlinked&&!G&&(0,F.jsxs)(`p`,{className:`dish-sheet__serving dish-sheet__manual`,children:[S(`edit.edible.manual`,{gross:X.text(U.grossG),kind:U.whole?S(`edit.edible.whole`):S(`edit.edible.gross_kind.${l(U.key)}`)}),` `,(0,F.jsx)(y,{variant:`plain`,small:!0,"aria-label":S(`edit.edible.relink_label`,{dish:w.trim()||J.name}),onClick:()=>{let e={...U,unlinked:void 0};W(e),D(he(e))},children:S(`edit.edible.relink`)})]}),Se&&(0,F.jsx)(`p`,{className:`dish-sheet__serving`,children:S(`edit.dish.unit_from_pack`)}),Te&&!R&&(0,F.jsx)(`p`,{className:`dish-sheet__serving`,children:S(`edit.dish.serving`,{weight:X.text(Te)})}),(0,F.jsxs)(`p`,{className:`dish-sheet__numbers tabular-nums`,"aria-live":`polite`,children:[(0,F.jsx)(`span`,{className:`dish-sheet__kcal`,children:S(`meal.kcal`,{n:C(Q.kcal)})}),` `,S(`edit.macros`,{p:C(Q.proteinG),f:C(Q.fatG),c:C(Q.carbsG)})]}),U&&!U.unlinked&&!G&&(0,F.jsx)(me,{edible:U,original:J}),$!==void 0&&(0,F.jsxs)(`div`,{className:`dish-sheet__swap tabular-nums`,role:`status`,children:[(0,F.jsx)(`span`,{"aria-hidden":`true`,children:ye(S(`edit.dish.replaced`,{old:`\0`,new:C(Math.round(Q.kcal)),w:X.text(E??t)}),C(Math.round($)))}),(0,F.jsx)(`span`,{className:`dish-sheet__sr`,children:S(`edit.dish.replaced_sr`,{old:C(Math.round($)),new:C(Math.round(Q.kcal)),w:X.text(E??t)})}),(0,F.jsxs)(y,{variant:`plain`,small:!0,onClick:I?Oe:x?.onRevert,children:[(0,F.jsx)(re,{"aria-hidden":`true`}),S(`edit.dish.undo`)]})]}),a&&!I&&(0,F.jsx)(pe,{kind:A?.dish?A.dish.from===`mine`?`mine`:`barcode`:a.kind,code:A?.barcode??a.code,original:J,savedAt:A?.dish?void 0:a.savedAt}),K&&!I&&(0,F.jsx)(fe,{state:K,onReplace:()=>void we()})]})})}function ye(e,t){let[n,r]=e.split(`\0`);return(0,F.jsxs)(F.Fragment,{children:[n,(0,F.jsx)(`del`,{children:t}),r]})}var P,be,F;function I(){return(I=e((()=>{P=t(),g(),_(),be=ae(),a(),s(),d(),T(),w(),C(),oe(),E(),D(),x(),p(),M(),b(),S(),F=f(),N.__docgenInfo={description:`Sheet «Dish» (OCT-16 4.4): rename, weight with live numbers, delete. The screen mounts it while open.`,methods:[],displayName:`DishSheet`,props:{original:{required:!0,tsType:{name:`intersection`,raw:`Nutrients & { name: string; grams: number; unit?: DishUnit }`,elements:[{name:`Nutrients`},{name:`signature`,type:`object`,raw:`{ name: string; grams: number; unit?: DishUnit }`,signature:{properties:[{key:`name`,value:{name:`string`,required:!0}},{key:`grams`,value:{name:`number`,required:!0}},{key:`unit`,value:{name:`DishUnit`,required:!1}}]}}]},description:"Values every recalculation starts from (AC-3.2); `name` is the current name."},grams:{required:!0,tsType:{name:`number`},description:`Current weight on the screen.`},units:{required:!0,tsType:{name:`Units`},description:``},source:{required:!1,tsType:{name:`signature`,type:`object`,raw:`{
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
}`,signature:{properties:[{key:`name`,value:{name:`string`,required:!0}},{key:`grams`,value:{name:`number`,required:!0}},{key:`unit`,value:{name:`DishUnit`,required:!1}},{key:`eatenAt`,value:{name:`string`,required:!0}},{key:`foodId`,value:{name:`string`,required:!1},description:`Logged from the food database (ADR-0042 §5).`}]}}]}],raw:`HistoryDish[]`}],raw:`Promise<HistoryDish[]>`}},required:!1}},{key:`products`,value:{name:`Array`,elements:[{name:`Product`}],raw:`Product[]`,required:!0}},{key:`recipes`,value:{name:`Array`,elements:[{name:`Recipe`}],raw:`Recipe[]`,required:!0}}]}},description:`Set: «Find in database» by the name replaces the dish, the weight stays (OCT-587 4.1).`},revert:{required:!1,tsType:{name:`signature`,type:`object`,raw:`{ kcal: number; onRevert: () => void }`,signature:{properties:[{key:`kcal`,value:{name:`number`,required:!0}},{key:`onRevert`,value:{name:`signature`,type:`function`,raw:`() => void`,signature:{arguments:[],return:{name:`void`}},required:!0}}]}},description:`Replaced before and not saved yet: «Undo» puts the dish back as it was (OCT-587 4.3).`}}}})))()}export{I as n,N as t};