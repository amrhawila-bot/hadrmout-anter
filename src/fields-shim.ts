// Input limits for the standalone build. These mirror the server action
// schemas in server/src/actions.ts; the Muse build derives them from the
// schemas automatically, while the static Vercel build uses this table.
export function actionFields<T = unknown>(): any {
  return {
    saveItem: {
      name: { maxLength: 160, required: true },
      description: { maxLength: 600 },
    },
    saveCategory: {
      name: { maxLength: 80, required: true },
      slug: { maxLength: 40, required: true },
    },
    saveTrayOption: {
      name: { maxLength: 120, required: true },
    },
    saveSettings: {
      tagline: { maxLength: 160 },
      hotline: { maxLength: 30 },
    },
  };
}
