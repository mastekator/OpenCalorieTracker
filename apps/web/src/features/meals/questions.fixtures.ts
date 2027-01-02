import type { Drink, Recipe, Recognition } from '@oct/shared';

const d = (
  name: string,
  grams: number,
  kcal: number,
  proteinG: number,
  fatG: number,
  carbsG: number,
) => ({ name, grams, kcal, proteinG, fatG, carbsG });
const o = (label: string, ...rest: Parameters<typeof d>) => ({
  label,
  ...d(...rest),
});

/** Cases K1–K6 of the AI's questions (product OCT-232 §10, design OCT-234 H), as the API sends them. */
export const QUESTION_CASES = {
  /** K1: the salad's dressing; the guess is mayo. */
  k1: {
    dishes: [
      {
        ...d('Vegetable salad with mayo', 250, 260, 3, 24, 9),
        confidence: 0.6,
      },
      { ...d('Grilled chicken', 120, 198, 37, 5, 0), confidence: 0.85 },
    ],
    questions: [
      {
        dish: 0,
        text: 'What’s the salad dressing?',
        guess: 0,
        options: [
          o('Mayo', 'Vegetable salad with mayo', 250, 260, 3, 24, 9),
          o('Yogurt', 'Vegetable salad with yogurt', 250, 110, 5, 4, 11),
          o('Oil', 'Vegetable salad with oil', 250, 200, 3, 18, 9),
          o('No dressing', 'Vegetable salad', 250, 50, 3, 0, 9),
        ],
      },
    ],
  },
  /** K2: what it looked like — sweet potato, pumpkin or carrot. */
  k2: {
    dishes: [
      { ...d('Baked sweet potato', 200, 172, 3, 0, 40), confidence: 0.6 },
    ],
    questions: [
      {
        dish: 0,
        text: 'What is this?',
        guess: 0,
        options: [
          o('Sweet potato', 'Baked sweet potato', 200, 172, 3, 0, 40),
          o('Pumpkin', 'Baked pumpkin', 220, 57, 2, 0, 13),
          o('Carrot', 'Baked carrot', 200, 80, 2, 0, 18),
        ],
      },
    ],
  },
  /** K3: a homemade dish; the own recipe goes through «Other…». */
  k3: {
    dishes: [
      { ...d('Classic cheesecake', 150, 480, 9, 34, 35), confidence: 0.6 },
      { ...d('Coffee with milk', 250, 60, 3, 3, 5), confidence: 0.85 },
    ],
    questions: [
      {
        dish: 0,
        text: 'Which cheesecake?',
        guess: 0,
        options: [
          o('Classic', 'Classic cheesecake', 150, 480, 9, 34, 35),
          o(
            'Light, cottage cheese',
            'Cottage cheese cheesecake',
            150,
            270,
            20,
            12,
            22,
          ),
        ],
      },
    ],
  },
  /** K4 and K5: what is in the coffee and how the patty was cooked; none about the buckwheat. */
  k4k5: {
    dishes: [
      { ...d('Fried chicken patty', 120, 290, 22, 19, 8), confidence: 0.6 },
      { ...d('Boiled buckwheat', 150, 165, 6, 2, 32), confidence: 0.85 },
      { ...d('Coffee with milk', 250, 60, 3, 3, 5), confidence: 0.7 },
    ],
    questions: [
      {
        dish: 0,
        text: 'How was it cooked?',
        guess: 0,
        options: [
          o('Fried', 'Fried chicken patty', 120, 290, 22, 19, 8),
          o('Baked', 'Baked chicken patty', 120, 200, 23, 9, 7),
          o('Boiled', 'Boiled chicken patty', 120, 180, 23, 8, 6),
        ],
      },
      {
        dish: 2,
        text: 'What’s in the coffee?',
        guess: 1,
        options: [
          o('Nothing', 'Black coffee', 250, 5, 0, 0, 0),
          o('Milk', 'Coffee with milk', 250, 60, 3, 3, 5),
          o('Sugar', 'Coffee with sugar', 250, 45, 0, 0, 10),
          o('Milk and sugar', 'Coffee with milk and sugar', 250, 100, 3, 3, 15),
        ],
      },
    ],
  },
  /** K6: no photo, «60 g oatmeal» — water or milk. */
  k6: {
    dishes: [
      { ...d('Oatmeal with water', 60, 211, 7, 4, 36), confidence: 0.6 },
    ],
    questions: [
      {
        dish: 0,
        text: 'Made with water or milk?',
        guess: 0,
        options: [
          o('Water', 'Oatmeal with water', 60, 211, 7, 4, 36),
          o('Milk', 'Oatmeal with milk', 60, 290, 11, 9, 42),
        ],
      },
    ],
  },
  /** ADR-0062: «What is it?» about two identical lattes; a magic comes in its own smaller cup. */
  what: {
    dishes: [0, 1].map(() => ({
      ...d('Latte', 240, 130, 7, 7, 10),
      confidence: 0.9,
      unit: 'ml',
      drink: true,
    })),
    questions: [0, 1].map((dish) => ({
      dish,
      text: 'What is it?',
      guess: 0,
      what: true,
      options: [
        o('Latte', 'Latte', 240, 130, 7, 7, 10),
        o('Magic', 'Magic', 150, 110, 6, 6, 8),
        o('Cappuccino', 'Cappuccino', 180, 90, 5, 5, 7),
      ],
    })),
  },
  /** OCT-1448: the user's own drink among the options, in its usual volume. */
  own: {
    dishes: [
      {
        ...d('Cappuccino', 220, 110, 6, 6, 9),
        confidence: 0.8,
        unit: 'ml',
        drink: true,
      },
    ],
    questions: [
      {
        dish: 0,
        text: 'What is it?',
        guess: 1,
        what: true,
        options: [
          {
            ...o('Magic coffee', 'Magic coffee', 160, 90, 5, 5, 7),
            drinkId: 9,
          },
          o('Cappuccino', 'Cappuccino', 220, 110, 6, 6, 9),
          o('Latte', 'Latte', 220, 130, 7, 7, 10),
        ],
      },
    ],
  },
  /** OCT-1448: the photo's name is an own drink's; the app asks, the model did not. */
  iced: {
    dishes: [
      {
        ...d('Iced Americano', 300, 15, 1, 0, 3),
        confidence: 0.8,
        unit: 'ml',
        drink: true,
      },
    ],
    questions: [
      {
        dish: 0,
        text: 'Is this your drink?',
        guess: 1,
        what: true,
        app: true,
        options: [
          {
            ...o('Iced Americano (mine)', 'Iced Americano', 250, 10, 1, 0, 2),
            drinkId: 12,
          },
          o('Iced Americano', 'Iced Americano', 300, 15, 1, 0, 3),
        ],
      },
    ],
  },
  /** OCT-1199: «What is it?» about a mixed plate; the options are whole dishes with their own portions. */
  plate: {
    dishes: [
      { ...d('Chicken with rice', 450, 620, 35, 20, 75), confidence: 0.6 },
    ],
    questions: [
      {
        dish: 0,
        text: 'What is it?',
        guess: 0,
        what: true,
        options: [
          o('Chicken with rice', 'Chicken with rice', 450, 620, 35, 20, 75),
          o('Nasi campur', 'Nasi campur', 450, 780, 32, 30, 90),
          o('Nasi goreng', 'Nasi goreng', 350, 600, 18, 22, 80),
        ],
      },
    ],
  },
  /** K7: «Is it your recipe?» (OCT-352 3.1): the user's cheesecake, the guess the usual one. */
  k7: {
    dishes: [{ ...d('Cheesecake', 150, 480, 9, 34, 35), confidence: 0.6 }],
    questions: [
      {
        dish: 0,
        text: 'Is it your recipe?',
        guess: 1,
        options: [
          {
            ...o('My cheesecake', 'My cheesecake', 150, 400, 9, 30, 30),
            recipe: 'My cheesecake',
            recipeId: 10,
          },
          o('Regular cheesecake', 'Cheesecake', 150, 480, 9, 34, 35),
        ],
      },
    ],
  },
  /** OCT-1568: four of one name — own recipe 1, Anna's recipe 21, cooked dish 7 and the guess. */
  shared: {
    dishes: [{ ...d('Rice with meat', 300, 390, 8, 1, 84), confidence: 0.6 }],
    questions: [
      {
        dish: 0,
        text: 'What is it?',
        guess: 3,
        what: true,
        options: [
          { ...o('Pilaf', 'Homemade pilaf', 250, 400, 9, 8, 60), recipeId: 1 },
          { ...o('Pilaf', 'Homemade pilaf', 250, 400, 9, 8, 60), recipeId: 21 },
          {
            ...o('Pilaf', 'Homemade pilaf', 300, 600, 30, 30, 30),
            readyDishId: 7,
          },
          o('Homemade pilaf', 'Homemade pilaf', 300, 390, 8, 1, 84),
        ],
      },
    ],
  },
} satisfies Record<
  string,
  Required<Omit<Recognition, 'answeredBy' | 'wholeQuestions'>>
>;

/** The own drink of the `own` case. */
export const MAGIC: Drink = {
  id: 9,
  name: 'Magic coffee',
  illustration: 'drinks',
  kcal: 56.3,
  proteinG: 3.1,
  fatG: 3.1,
  carbsG: 4.4,
  countsWater: false,
  photoId: null,
  defaultMl: 160,
  deleted: false,
};

/** The own drink of the `iced` case. */
export const ICED: Drink = {
  ...MAGIC,
  id: 12,
  name: 'Iced Americano',
  kcal: 4,
  proteinG: 0.4,
  fatG: 0,
  carbsG: 0.8,
  defaultMl: 250,
};

/** K7's recipe, without ingredients: 160 kcal/100 g (ADR-0035 §2). */
export const CHEESECAKE: Recipe = {
  id: 10,
  name: 'My cheesecake',
  cookedG: null,
  servings: null,
  note: null,
  photoId: null,
  ingredients: [],
  steps: [],
  per100: { kcal: 160, proteinG: 9.3, fatG: 8, carbsG: 13.3 },
  servingG: 150,
  lastLoggedAt: null,
  updatedAt: '2026-11-19T10:00:00.000Z',
};
