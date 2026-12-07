
import { Category, Product } from '../types';

/**
 * Shared fallback category.
 *
 * Actual product categories are loaded dynamically from
 * Supabase's product_categories table for each business.
 *
 * Do not add business-specific categories here.
 */
export const categories: Category[] = [
    { id: 'all', name: 'All', icon: 'grid' },
];

/**
 * No hardcoded products.
 *
 * Kept temporarily for compatibility with files that
 * may still import products.
 *
 * All real products must come from Supabase.
 */
export const products: Product[] = [];
