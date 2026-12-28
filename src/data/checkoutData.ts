import type { Customer } from '../models/Customer.js';
import type { ProductName } from './products.js';

export const checkoutCustomer: Customer = {
  firstName: 'Ada',
  lastName: 'Lovelace',
  postalCode: '10115',
};

export const productsToPurchase: readonly ProductName[] = [
  'Sauce Labs Backpack',
  'Sauce Labs Fleece Jacket',
  'Sauce Labs Bike Light',
];

export const ORDER_CONFIRMATION = 'Thank you for your order!';
