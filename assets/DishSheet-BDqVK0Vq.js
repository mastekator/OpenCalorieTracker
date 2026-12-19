import{n as e}from"./rolldown-runtime-sJBDdmOt.js";import{t}from"./react-DlPsW1c0.js";import{Yr as n,at as r,bi as i,ct as ee,d as a,ea as o,n as s,si as c,ut as l}from"./dist-2fH6Nw1t.js";import{a as te,i as u,o as d,r as f}from"./i18n-cbM58qSU.js";import{t as p}from"./jsx-runtime-MKhVqBIO.js";import{n as m,t as ne}from"./info-CIsPC-kl.js";import{n as re,t as ie}from"./search-CfcSeMG8.js";import{n as ae,t as oe}from"./undo-2-B2tQ_5QP.js";import{n as se,t as ce}from"./x-DDag5CR1.js";import{t as le}from"./react-dom-B2lTHb2f.js";import{n as ue,t as h}from"./Button-EfFqPAOm.js";import{i as de,n as g}from"./Toast-BY2Kqbfg.js";import{n as _,t as fe}from"./Sheet-wyThk5bN.js";import{n as v,t as y}from"./Field-v3wun2bI.js";import{r as pe,t as b}from"./weightUnits-CAkLcGAm.js";import{a as me,i as he,n as x,r as S,t as ge}from"./PackageMicrosForm-i5cvai8c.js";import{n as _e,t as ve}from"./DishMicros-Cih0byY9.js";import{n as C,t as ye}from"./WeightStepper-BdAmCh83.js";import{i as w,n as be,r as xe,t as Se}from"./EdibleBlock-BoDXNiuO.js";import{n as T,r as E}from"./ManualDishSheet-DLyk6SeU.js";import{c as Ce,l as we,n as D,t as Te}from"./AmountPicker-BgJV5diz.js";import{n as O,t as Ee}from"./AltBarcodeHint-B8f_x4Lw.js";import{n as k,t as De}from"./DishSourceBlock-ConHknu_.js";function Oe({name:e,grams:t,unit:r,units:i,foods:ee,history:a,products:s,recipes:c,onPick:l,onClose:te}){let{t:d}=u(),f=pe(i,r),[p,m]=(0,A.useState)(e);return(0,j.jsx)(fe,{open:!0,onClose:te,title:d(`edit.dish.replace.title`),children:(0,j.jsxs)(`div`,{className:`manual-dish`,children:[(0,j.jsx)(y,{label:d(`manual_dish.search.label`),type:`search`,maxLength:80,value:p,onFocus:e=>e.currentTarget.select(),onChange:e=>m(e.target.value),autoComplete:`off`,action:p&&(0,j.jsx)(`button`,{type:`button`,className:`field__action`,"aria-label":d(`manual_dish.search.clear`),onClick:()=>m(``),children:(0,j.jsx)(ce,{"aria-hidden":`true`})})}),(0,j.jsxs)(`p`,{className:`food-search__note`,children:[(0,j.jsx)(ne,{"aria-hidden":`true`}),d(`edit.dish.replace.note`,{w:f.text(t)})]}),(0,j.jsx)(T,{query:p,units:i,grams:t,recipes:c,products:s.filter(e=>e.savedAt&&e.kcal100!=null),history:a,foods:ee,onRecipe:e=>l({name:e.name,unit:`g`,...n(e),source:`recipe`,recipeId:e.id}),onHistory:e=>l({name:e.name,unit:e.unit??`g`,...M(e,e.grams),...e.micros&&{micros:o(e.micros,t=>t*100/e.grams)},...e.foodId?{source:`food`,foodId:e.foodId}:{source:`manual`}}),onProduct:e=>l({name:e.name??e.brand??e.code,unit:e.per??`g`,kcal:e.kcal100,proteinG:e.protein100??0,fatG:e.fat100??0,carbsG:e.carbs100??0,source:`barcode`,barcode:e.code,...e.micros&&{micros:e.micros}}),onFood:e=>l({name:e.name,unit:e.per,kcal:e.kcal100,proteinG:e.protein100,fatG:e.fat100,carbsG:e.carbs100,source:`food`,foodId:e.id,...e.micros100&&{micros:e.micros100}})})]})})}var A,j,M;function N(){return(N=e((()=>{A=t(),m(),se(),s(),f(),v(),_(),b(),E(),j=p(),M=(e,t)=>({kcal:e.kcal*100/t,proteinG:e.proteinG*100/t,fatG:e.fatG*100/t,carbsG:e.carbsG*100/t}),Oe.__docgenInfo={description:`Sheet «Replace the dish» (OCT-587 4.2): the manual search with the dish's name.`,methods:[],displayName:`ReplaceDishSheet`,props:{foods:{required:!1,tsType:{name:`signature`,type:`function`,raw:`(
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
}`,signature:{properties:[{key:`name`,value:{name:`string`,required:!0}},{key:`unit`,value:{name:`DishUnit`,required:!0}},{key:`source`,value:{name:`DishItemInput['source']`,raw:`DishItemInput['source']`,required:!0}},{key:`foodId`,value:{name:`string`,required:!1}},{key:`barcode`,value:{name:`string`,required:!1}},{key:`recipeId`,value:{name:`number`,required:!1}}]}}]},name:`swap`}],return:{name:`void`}}},description:`A row tapped: the dish is replaced at once, no amount sheet (OCT-587 4.2).`},onClose:{required:!0,tsType:{name:`signature`,type:`function`,raw:`() => void`,signature:{arguments:[],return:{name:`void`}}},description:``}}}})))()}function P({original:e,grams:t,units:n,source:o,alt:s,lookup:d,product:f,amount:p,edible:m,onDone:ne,onDelete:re,onClose:ae,amountTitle:se,edibleTitle:ce,deleteLabel:le,title:ue,find:g,revert:_,microsSource:v,packMicros:b}){let{t:x,num:S}=u(),_e=de(),[C,w]=(0,F.useState)(e.name),[T,E]=(0,F.useState)(t>=i.min&&t<=i.max?t:null),[we,D]=(0,F.useState)(!1),O=(0,F.useRef)(null),[k,A]=(0,F.useState)(),[j,M]=(0,F.useState)(!1),[N,P]=(0,F.useState)(),[R,Ae]=(0,F.useState)(f),[je,Me]=(0,F.useState)(p??{mode:`weight`,value:t}),[Ne,Pe]=(0,F.useState)({}),[z,B]=(0,F.useState)(m),[Fe,V]=(0,F.useState)(!1),[H,U]=(0,F.useState)({}),W=R&&{...R,...Ne},[G,K]=(0,F.useState)(s&&{kind:`offer`,code:s.code,...s.product?.kcal100!=null&&{product:{name:r(s.product,s.product.kcal100,e.name).name,kcal100:s.product.kcal100,mine:s.from===`mine`}}}),q=N?{...N,grams:100}:k?.dish??e,J=R?.per??q.unit??`g`,Y=pe(n,J),X=x(J===`ml`?`edit.weight.label_ml`:`edit.weight.label`,{dish:C.trim()||q.name}),Ie=J===`ml`&&(k?.dish||o&&o.kind!==`code`),Z=c(q,T??t),Le=he(Z.micros,me(H,T??t)),Re=(t,n)=>{if(n.product?.kcal100==null||!n.from)return!1;let i={...r(n.product,n.product.kcal100,e.name),from:n.from};A({barcode:t,dish:i}),B(void 0),w(i.name),D(!1),Ae(n.product),Pe({}),U({}),V(!1);let a=l(n.product);return Me(a),E(Ce(n.product)?ee(n.product,a):i.grams),!0},ze=async()=>{if(!s||G?.kind!==`offer`)return;let e=o?.kind===`code`;if(Re(s.code,{product:s.product,from:s.from??null}))return K({kind:`result`,result:{product:s.product,from:s.from,off:`found`},ai:e});A({barcode:s.code}),U({}),K({kind:`searching`,code:s.code});let t;try{t=d?await d(s.code):{product:null,from:null,off:`down`}}catch{t={product:null,from:null,off:`down`}}Re(s.code,t),K({kind:`result`,result:t,ai:e})},Be=k?.dish?null:o?.servingG,Ve=()=>{let e=C.trim();if(!e)return(0,I.flushSync)(()=>D(!0)),O.current?.focus();T!==null&&ne(e,T,N?{swap:N}:k,R&&je,R&&Ne,z,...Object.keys(H).length?[H]:[])},He=e=>{M(!1),P(e),w(e.name),D(!1),B(void 0),E(T??t)},Ue=()=>{P(void 0),w(e.name),B(m)},Q=N?c(e,T??t).kcal:_?.kcal,$=k?.barcode??o?.code;return Fe?(0,L.jsx)(ge,{product:`${C.trim()||q.name}${te}${Y.text(T??t)}`,unit:J,grams:T??t,micros:Le,barcode:!!$,read:b?.read,onBack:()=>V(!1),onSave:e=>{(0,I.flushSync)(()=>V(!1)),U(t=>({...t,...e})),_e({text:x($?`micros.pack.saved_barcode`:`micros.pack.saved`)})}}):j&&g?(0,L.jsx)(Oe,{...g,name:C.trim()||e.name,grams:T??t,unit:J,units:n,onPick:He,onClose:()=>M(!1)}):(0,L.jsx)(fe,{open:!0,onClose:ae,title:ue??x(`edit.dish.title`),footer:(0,L.jsxs)(L.Fragment,{children:[(0,L.jsx)(h,{onClick:Ve,children:x(`edit.dish.done`)}),(0,L.jsx)(h,{variant:`danger-plain`,onClick:re,children:le??x(`edit.dish.delete`)})]}),children:(0,L.jsxs)(`div`,{className:`dish-sheet`,children:[(0,L.jsx)(y,{ref:O,label:x(`edit.dish.name`),value:C,hint:x(`edit.dish.name_hint`),error:we?x(`edit.dish.name_err`):void 0,onChange:e=>{w(e.target.value),D(!1)},action:g&&!N&&!k&&!_&&(0,L.jsxs)(h,{variant:`tonal`,small:!0,onClick:()=>M(!0),children:[(0,L.jsx)(ie,{"aria-hidden":`true`}),x(`edit.dish.find`)]})}),z&&!z.unlinked&&!W?(0,L.jsx)(Se,{edible:z,title:ce,name:C.trim()||q.name,units:n,onChange:(e,t)=>{B(e),E(t)}}):W?(0,L.jsx)(Te,{title:se,product:W,amount:je,grams:T,units:n,label:X,onChange:(e,t)=>{Me(e),E(t)},onPack:e=>Pe(t=>({...t,...e}))},W.code):z?(0,L.jsxs)(`div`,{className:`amount__head`,children:[(0,L.jsx)(`span`,{className:`amount__label`,children:x(`edit.edible.weight`)}),(0,L.jsx)(`div`,{className:`portion__grams`,children:(0,L.jsx)(ye,{grams:T,units:n,unit:J,label:X,onChange:E})})]}):(0,L.jsx)(ye,{grams:T,units:n,unit:J,label:X,onChange:E}),z?.unlinked&&!W&&(0,L.jsxs)(`p`,{className:`dish-sheet__serving dish-sheet__manual`,children:[x(`edit.edible.manual`,{gross:Y.text(z.grossG),kind:z.whole?x(`edit.edible.whole`):x(`edit.edible.gross_kind.${a(z.key)}`)}),` `,(0,L.jsx)(h,{variant:`plain`,small:!0,"aria-label":x(`edit.edible.relink_label`,{dish:C.trim()||q.name}),onClick:()=>{let e={...z,unlinked:void 0};B(e),E(xe(e))},children:x(`edit.edible.relink`)})]}),Ie&&(0,L.jsx)(`p`,{className:`dish-sheet__serving`,children:x(`edit.dish.unit_from_pack`)}),Be&&!R&&(0,L.jsx)(`p`,{className:`dish-sheet__serving`,children:x(`edit.dish.serving`,{weight:Y.text(Be)})}),(0,L.jsxs)(`p`,{className:`dish-sheet__numbers tabular-nums`,"aria-live":`polite`,children:[(0,L.jsx)(`span`,{className:`dish-sheet__kcal`,children:x(`meal.kcal`,{n:S(Z.kcal)})}),` `,x(`edit.macros`,{p:S(Z.proteinG),f:S(Z.fatG),c:S(Z.carbsG)})]}),z&&!z.unlinked&&!W&&(0,L.jsx)(be,{edible:z,original:q}),Q!==void 0&&(0,L.jsxs)(`div`,{className:`dish-sheet__swap tabular-nums`,role:`status`,children:[(0,L.jsx)(`span`,{"aria-hidden":`true`,children:ke(x(`edit.dish.replaced`,{old:`\0`,new:S(Math.round(Z.kcal)),w:Y.text(T??t)}),S(Math.round(Q)))}),(0,L.jsx)(`span`,{className:`dish-sheet__sr`,children:x(`edit.dish.replaced_sr`,{old:S(Math.round(Q)),new:S(Math.round(Z.kcal)),w:Y.text(T??t)})}),(0,L.jsxs)(h,{variant:`plain`,small:!0,onClick:N?Ue:_?.onRevert,children:[(0,L.jsx)(oe,{"aria-hidden":`true`}),x(`edit.dish.undo`)]})]}),o&&!N&&(0,L.jsx)(De,{kind:k?.dish?k.dish.from===`mine`?`mine`:`barcode`:o.kind,code:k?.barcode??o.code,original:q,savedAt:k?.dish?void 0:o.savedAt}),G&&!N&&(0,L.jsx)(Ee,{state:G,onReplace:()=>void ze()}),v&&(0,L.jsx)(ve,{micros:Le,source:N?N.source:k?.dish?`barcode`:v,amount:Y.text(T??t),onPack:b&&!N?()=>V(!0):void 0})]})})}function ke(e,t){let[n,r]=e.split(`\0`);return(0,L.jsxs)(L.Fragment,{children:[n,(0,L.jsx)(`del`,{children:t}),r]})}var F,I,L;function R(){return(R=e((()=>{F=t(),re(),ae(),I=le(),s(),S(),f(),O(),D(),we(),ue(),_e(),k(),w(),b(),v(),N(),x(),_(),g(),C(),d(),L=p(),P.__docgenInfo={description:`Sheet «Dish» (OCT-16 4.4): rename, weight with live numbers, delete. The screen mounts it while open.`,methods:[],displayName:`DishSheet`,props:{original:{required:!0,tsType:{name:`intersection`,raw:`Nutrients & { name: string; grams: number; unit?: DishUnit }`,elements:[{name:`Nutrients`},{name:`signature`,type:`object`,raw:`{ name: string; grams: number; unit?: DishUnit }`,signature:{properties:[{key:`name`,value:{name:`string`,required:!0}},{key:`grams`,value:{name:`number`,required:!0}},{key:`unit`,value:{name:`DishUnit`,required:!1}}]}}]},description:"Values every recalculation starts from (AC-3.2); `name` is the current name."},grams:{required:!0,tsType:{name:`number`},description:`Current weight on the screen.`},units:{required:!0,tsType:{name:`Units`},description:``},source:{required:!1,tsType:{name:`signature`,type:`object`,raw:`{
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
}`,signature:{properties:[{key:`name`,value:{name:`string`,required:!0}},{key:`grams`,value:{name:`number`,required:!0}},{key:`unit`,value:{name:`DishUnit`,required:!1}},{key:`eatenAt`,value:{name:`string`,required:!0}},{key:`foodId`,value:{name:`string`,required:!1},description:`Logged from the food database (ADR-0042 §5).`}]}}]}],raw:`HistoryDish[]`}],raw:`Promise<HistoryDish[]>`}},required:!1}},{key:`products`,value:{name:`Array`,elements:[{name:`Product`}],raw:`Product[]`,required:!0}},{key:`recipes`,value:{name:`Array`,elements:[{name:`Recipe`}],raw:`Recipe[]`,required:!0}}]}},description:`Set: «Find in database» by the name replaces the dish, the weight stays (OCT-587 4.1).`},revert:{required:!1,tsType:{name:`signature`,type:`object`,raw:`{ kcal: number; onRevert: () => void }`,signature:{properties:[{key:`kcal`,value:{name:`number`,required:!0}},{key:`onRevert`,value:{name:`signature`,type:`function`,raw:`() => void`,signature:{arguments:[],return:{name:`void`}},required:!0}}]}},description:`Replaced before and not saved yet: «Undo» puts the dish back as it was (OCT-587 4.3).`},microsSource:{required:!1,tsType:{name:`string`},description:`The micros module is on: the dish's source, for its micros block (ADR-0053 §8); none: no block.`},packMicros:{required:!1,tsType:{name:`signature`,type:`object`,raw:`{ read?: (file: File) => Promise<PackRead | null | undefined> }`,signature:{properties:[{key:`read`,value:{name:`signature`,type:`function`,raw:`(file: File) => Promise<PackRead | null | undefined>`,signature:{arguments:[{type:{name:`File`},name:`file`}],return:{name:`Promise`,elements:[{name:`union`,raw:`PackRead | null | undefined`,elements:[{name:`signature`,type:`object`,raw:`{ micros: Micros; grams: number }`,signature:{properties:[{key:`micros`,value:{name:`Micros`,required:!0}},{key:`grams`,value:{name:`number`,required:!0}}]}},{name:`null`},{name:`undefined`}]}],raw:`Promise<PackRead | null | undefined>`}},required:!1}}]}},description:"Set with `microsSource`: «From the package» is offered (ADR-0064 §6); `read`: AI with photos is ready."}}}})))()}export{R as n,P as t};