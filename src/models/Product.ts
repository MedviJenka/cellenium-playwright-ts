/** A product as displayed on a page. Prices are integer cents to avoid floating-point drift. */
export interface Product {
  name: string;
  priceCents: number;
}
