/** Pages that must redirect unauthenticated visitors to the login page. */
export const protectedRoutes = [
  '/inventory.html',
  '/inventory-item.html?id=4',
  '/cart.html',
  '/checkout-step-one.html',
  '/checkout-step-two.html',
  '/checkout-complete.html',
] as const;

/** The guard message names the path without its query string. */
export function routeGuardError(route: string): string {
  const [pathname] = route.split('?');
  return `Epic sadface: You can only access '${pathname}' when you are logged in.`;
}

export interface InjectionPayload {
  description: string;
  value: string;
}

/**
 * Inputs an attacker might type into the login form. None of them may log in or run script.
 * SauceDemo checks credentials in the browser and has no backend or database, so the quote payloads
 * only show that unusual characters are handled as plain text. They are not SQL-injection tests:
 * on an application with a backend, test injection at the API level and with a security scanner.
 */
export const loginInjectionPayloads: readonly InjectionPayload[] = [
  { description: 'script tag', value: '<script>window.__xss = true</script>' },
  { description: 'image onerror handler', value: '<img src=x onerror="window.__xss = true">' },
  { description: 'quotes with an OR clause', value: "' OR '1'='1" },
  { description: 'a quote and a comment marker', value: "standard_user'--" },
];

export const SESSION_COOKIE = 'session-username';
