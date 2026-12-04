// Тестовые аккаунты для проверки проекта. Пароль у всех одинаковый.
// На странице входа их можно скрыть переменной окружения SHOW_DEMO_ACCOUNTS=false.
export const DEMO_PASSWORD = "Pizza2026";

export const DEMO_EMAILS = [
  "aidana@example.com",
  "nurlan.cook@linkpizza.kz",
  "erlan.courier@linkpizza.kz",
  "madina.manager@linkpizza.kz",
  "admin@linkpizza.kz",
];

export const showDemoAccounts = () => process.env.SHOW_DEMO_ACCOUNTS !== "false";
