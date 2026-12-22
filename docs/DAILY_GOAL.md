# How the daily goal is calculated

The app explains your own numbers step by step under **Profile → How it’s calculated**. This is the general formula behind it (`packages/shared/src/norm/calculate.ts`). In US units, height and weight are converted to cm and kg first.

1. **Energy at rest** (basal metabolic rate, Mifflin–St Jeor), age in full years:
   - men: `10 × weight (kg) + 6.25 × height (cm) − 5 × age + 5`
   - women: `10 × weight (kg) + 6.25 × height (cm) − 5 × age − 161`
2. **A typical day** (total daily energy expenditure) = energy at rest × activity factor:

   | Activity  | Typical day                              | Factor |
   | --------- | ---------------------------------------- | ------ |
   | Minimal   | desk job, almost no exercise             | 1.2    |
   | Light     | light workouts or walks 1–3 times a week | 1.375  |
   | Moderate  | workouts 3–5 times a week                | 1.55   |
   | High      | hard workouts 6–7 times a week           | 1.725  |
   | Very high | physical labour or 2 workouts a day      | 1.9    |

3. **Goal.** Maintain: no change. Lose or gain: the pace is the target weight over the weeks to the chosen date, or by default 0.5% of body weight a week to lose and 0.25% to gain. The daily change is `pace (kg/week) × 7,700 / 7` kcal (1 kg of body fat ≈ 7,700 kcal). The pace is flagged, never blocked: losing over 1% of body weight a week is fast, over 1.5% may harm health, gaining over 0.5% adds mostly fat.
4. **Safe minimum** (only when losing): the goal never goes below 1,200 kcal for women and 1,500 kcal for men. If the typical day is already below that, the goal is the typical day with no deficit.
5. **Rounding:** the goal is rounded to 10 kcal; macros are counted from the rounded goal.
6. **Macros:** protein 1.6 g per kg of body weight, kept within 10–35% of kcal; fat 30% of kcal; carbs the rest. 4 kcal per gram of protein and carbs, 9 per gram of fat; each rounded to a whole gram.

   To lose with both a target weight and a body fat goal, protein is the larger of 1.6 g per kg of body weight and 2.3 g per kg of the goal's lean mass: `2.3 × target weight × (1 − body fat goal)`, within the same 10–35%. At 82 kg with a goal of 76 kg and 15% that is 149 g instead of 131. A body fat goal never lowers protein and never changes the calories. 2.3 is the low end of a range found for lean, trained people in a calorie deficit.

A goal set manually replaces the calculation. Real energy use differs between people by about 10%, so update your weight every 1–2 weeks and adjust the goal if your weight doesn’t change as expected.

## Body fat goal

The body fat goal is optional. The rules are in `packages/shared/src/norm/body-goal.ts`; apart from one error (to lose, the goal must be below the current body fat), they only advise and never block saving.

**Where you are now.** Fat mass is weight × body fat %, lean mass is the rest: muscle, water, bones and organs. From 3 weighings with body fat the app uses the weight and body fat trends on the day of the last body fat reading; with 1–2 it takes the last reading as is, which is rough. A reading older than 30 days is marked with its date.

**What the goal means.** With a target weight, fat mass at the goal is target weight × body fat goal. Without one, lean mass is assumed to stay the same (lose, gain) or the weight is (maintain).

| Rule                                      | Threshold                                 | Why                                                                                                                                               |
| ----------------------------------------- | ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| Goal below the safe minimum               | men 8%, women 16%                         | NATA 2011 (table 2) puts the lowest reference values at 5% and 12%. The margin of 3–4 points is our choice: home scales are off by several points |
| Weight and body fat goals disagree (lose) | lean mass would change by 1 kg or more    | Our choice: less than that is within the measurement error                                                                                        |
| Lean mass would grow too fast (gain)      | over 1.5% of current lean mass a month    | Our own estimate, not a figure from a study. For scale, Benito 2020 found +1.53 kg on average per strength training programme in men              |
| Much of the lost weight is lean mass      | over 1/3 of it, after losing 2 kg or more | The usual rule of thumb, reviewed by Heymsfield 2014, is about a quarter                                                                          |
| Fat grows faster than lean mass (gain)    | after gaining 1 kg or more                | On a smaller change the split is noise                                                                                                            |

The last two also need at least 21 days and 4 body fat readings.

## Low, normal and high

The lower bound belongs to normal; the upper bound is already high.

- **BMI:** 18.5 and 25, the WHO classification for adults. **Weight:** the same bounds × height (m) squared.
- **Body fat** (Gallagher 2000, table 4), by age:

  | Age         | Men    | Women  |
  | ----------- | ------ | ------ |
  | 18–39       | 8–20%  | 21–33% |
  | 40–59       | 11–22% | 23–34% |
  | 60 and over | 13–25% | 24–36% |

  The study covers ages 20–79; we extend the outer rows to 18–19 and 80 and over. There are no bounds under 18.

**People of Asian descent.** The 2004 WHO consultation kept 18.5 and 25 as the international bounds and added 23 as a point from which health risk already grows. The body fat table above was made for white and African American adults. The same study has a separate table for Asian adults with higher numbers: men 13–23%, 13–24% and 14–24%, women 25–35%, 25–35% and 25–36% for the three age groups. The app doesn't ask about descent and shows one scale to everyone.

BMI can't tell fat from muscle, and home scales estimate body fat with an error of several points. All of this is for reference, not medical advice.

## Sources

- Mifflin M. D., St Jeor S. T. et al. A new predictive equation for resting energy expenditure in healthy individuals. _Am J Clin Nutr._ 1990;51(2):241–247. [doi:10.1093/ajcn/51.2.241](https://doi.org/10.1093/ajcn/51.2.241)
- Frankenfield D. et al. Comparison of predictive equations for resting metabolic rate in healthy nonobese and obese adults: a systematic review. _J Am Diet Assoc._ 2005;105(5):775–789. [doi:10.1016/j.jada.2005.02.005](https://doi.org/10.1016/j.jada.2005.02.005)
- FAO/WHO/UNU. [_Human energy requirements._](https://www.fao.org/4/y5686e/y5686e00.htm) 2004 (physical activity levels).
- McArdle W. D., Katch F. I., Katch V. L. _Exercise Physiology_ (activity factor scale).
- Hall K. D. et al. Quantification of the effect of energy imbalance on bodyweight. _Lancet._ 2011;378(9793):826–837. [doi:10.1016/S0140-6736(11)60812-X](<https://doi.org/10.1016/S0140-6736(11)60812-X>)
- Helms E. R. et al. Evidence-based recommendations for natural bodybuilding contest preparation: nutrition and supplementation. _JISSN._ 2014;11:20. [doi:10.1186/1550-2783-11-20](https://doi.org/10.1186/1550-2783-11-20)
- Roberts B. M., Helms E. R. et al. Nutritional recommendations for physique athletes. _J Hum Kinet._ 2020;71:79–108. [doi:10.2478/hukin-2019-0096](https://doi.org/10.2478/hukin-2019-0096)
- Turocy P. S. et al. NATA position statement: safe weight loss and maintenance practices in sport and exercise. _J Athl Train._ 2011;46(3):322–336. [doi:10.4085/1062-6050-46.3.322](https://doi.org/10.4085/1062-6050-46.3.322)
- Iraki J. et al. Nutrition recommendations for bodybuilders in the off-season. _Sports._ 2019;7(7):154. [doi:10.3390/sports7070154](https://doi.org/10.3390/sports7070154)
- NIH/NHLBI. [_Clinical Guidelines on the Identification, Evaluation, and Treatment of Overweight and Obesity in Adults._](https://www.nhlbi.nih.gov/files/docs/guidelines/ob_gdlns.pdf) 1998.
- Helms E. R. et al. A systematic review of dietary protein during caloric restriction in resistance trained lean athletes: a case for higher intakes. _Int J Sport Nutr Exerc Metab._ 2014;24(2):127–138. [doi:10.1123/ijsnem.2013-0054](https://doi.org/10.1123/ijsnem.2013-0054) (2.3–3.1 g of protein per kg of lean mass; checked by the abstract).
- Heymsfield S. B. et al. Weight loss composition is one-fourth fat-free mass: a critical review and critique of this widely cited rule. _Obes Rev._ 2014;15(4):310–321. [doi:10.1111/obr.12143](https://doi.org/10.1111/obr.12143) (checked by the abstract).
- Benito P. J. et al. A systematic review with meta-analysis of the effect of resistance training on whole-body muscle growth in healthy adult males. _Int J Environ Res Public Health._ 2020;17(4):1285. [doi:10.3390/ijerph17041285](https://doi.org/10.3390/ijerph17041285)
- Gallagher D. et al. Healthy percentage body fat ranges: an approach for developing guidelines based on body mass index. _Am J Clin Nutr._ 2000;72(3):694–701. [doi:10.1093/ajcn/72.3.694](https://doi.org/10.1093/ajcn/72.3.694)
- WHO Expert Consultation. Appropriate body-mass index for Asian populations and its implications for policy and intervention strategies. _Lancet._ 2004;363(9403):157–163. [doi:10.1016/S0140-6736(03)15268-3](<https://doi.org/10.1016/S0140-6736(03)15268-3>)
- Morton R. W. et al. A systematic review, meta-analysis and meta-regression of the effect of protein supplementation on resistance training-induced gains in muscle mass and strength. _Br J Sports Med._ 2018;52(6):376–384. [doi:10.1136/bjsports-2017-097608](https://doi.org/10.1136/bjsports-2017-097608)
- Jäger R. et al. ISSN Position Stand: protein and exercise. _JISSN._ 2017;14:20. [doi:10.1186/s12970-017-0177-8](https://doi.org/10.1186/s12970-017-0177-8)
- Institute of Medicine. _Dietary Reference Intakes for Energy, Carbohydrate, Fiber, Fat, Fatty Acids, Cholesterol, Protein, and Amino Acids._ 2005 (AMDR). [doi:10.17226/10490](https://doi.org/10.17226/10490)
- WHO. [_Healthy diet._](https://www.who.int/news-room/fact-sheets/detail/healthy-diet) Fact sheet.
- WHO. [Body mass index](https://www.who.int/data/gho/data/themes/topics/topic-details/GHO/body-mass-index) (BMI under 18.5 is underweight).
