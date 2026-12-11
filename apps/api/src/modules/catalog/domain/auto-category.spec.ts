import { inferCategory } from './auto-category';

describe('inferCategory', () => {
  it.each([
    ['Santoor Sandal Soap 100g', 'Bath Soaps'],
    ['Lifebuoy Handwash Refill', 'Bath Soaps'],
    ['Surf Excel Easy Wash 1kg', 'Detergents & Surf'],
    ['Vim Dishwash Bar', 'Detergents & Surf'],
    ['Knorr Tomato Soup', 'Soups & Noodles'],
    ['Maggi 2-Minute Noodles', 'Soups & Noodles'],
    ['Sona Masoori Rice 25kg', 'Rice & Grains'],
    ['Toor Dal 1kg', 'Dal & Pulses'],
    ['Freedom Sunflower Oil 1L', 'Oils & Ghee'],
    ['Parachute Coconut Hair Oil', 'Personal Care'],
    ['Colgate Strong Teeth Paste', 'Personal Care'],
    ['Parle-G Gold Biscuits', 'Snacks & Biscuits'],
    ['Cadbury Dairy Milk', 'Snacks & Biscuits'],
    ['Amul Taaza Milk 500ml', 'Dairy'],
    ['Red Label Tea 250g', 'Beverages'],
    ['Everest Garam Masala', 'Spices & Masala'],
    ['Good Knight Liquid Refill', 'Household'],
  ])('classifies %j into %j', (name, expected) => {
    expect(inferCategory(name)?.categoryName).toBe(expected);
  });

  it('matches custom shop categories when no built-in rule applies', () => {
    const res = inferCategory('Classmate Stationery Notebook', null, [
      { id: 'c-1', name: 'Stationery' },
    ]);
    expect(res).toEqual({ categoryId: 'c-1', categoryName: 'Stationery' });
  });

  it('returns null for unrecognized items instead of misclassifying', () => {
    expect(inferCategory('Mystery Widget XYZ')).toBeNull();
  });
});

describe('inferCategory by shop type', () => {
  const as = (type: string, name: string) => inferCategory(name, null, [], type)?.categoryName;

  it.each([
    ['Dolo 650 Tablet', 'Tablets & Capsules'],
    ['Benadryl Cough Syrup', 'Syrups'],
    ['Human Mixtard Insulin Injection', 'Injections'],
    ['Volini Pain Relief Gel', 'Ointments'],
    ['Electral ORS Powder', 'OTC & Wellness'],
    ['Pampers Baby Diaper', 'Baby Care'],
    ['Dr Morepen Glucometer', 'Devices'],
    ['Crepe Bandage 6 inch', 'Surgicals'],
  ])('medical shop: %j goes to %j', (name, expected) => {
    expect(as('MEDICAL', name)).toBe(expected);
  });

  it.each([
    ['Urea 45kg Bag', 'Chemical Fertilizers'],
    ['DAP 50kg', 'Chemical Fertilizers'],
    ['Zinc Sulphate 5kg', 'Micronutrients'],
    ['Azotobacter 1L', 'Bio Fertilizers'],
    ['Imidacloprid 17.8 SL', 'Insecticides'],
    ['Mancozeb 75 WP', 'Fungicides'],
    ['Glyphosate 41 SL', 'Herbicides'],
    ['Neem Oil 1L', 'Bio Pesticides'],
    ['Hybrid Paddy Seed 5kg', 'Seeds'],
    ['Knapsack Sprayer 16L', 'Farm Tools & Sprayers'],
  ])('agri shop: %j goes to %j', (name, expected) => {
    expect(as('AGRI', name)).toBe(expected);
  });

  it.each([
    ['Masala Chai', 'Beverages'],
    ['Cold Coffee', 'Beverages'],
    ['Chicken Biryani', 'Biryani & Rice'],
    ['Gulab Jamun', 'Desserts'],
    ['Paneer Tikka', 'Starters'],
    ['Sev Puri', 'Chaat'],
    ['Pav Bhaji', 'Pav'],
    ['Sunflower Oil 1L', 'Oils & Ghee'],
  ])('food shop: %j goes to %j', (name, expected) => {
    expect(as('FOOD', name)).toBe(expected);
  });

  it('keeps each shop type to its own rules', () => {
    expect(as('MEDICAL', 'Santoor Soap')).toBeUndefined();
    expect(as('AGRI', 'Dolo 650 Tablet')).toBeUndefined();
    expect(as('KIRANA', 'Urea 45kg Bag')).toBeUndefined();
    expect(as('KIRANA', 'Santoor Soap')).toBe('Bath Soaps');
    expect(as('GENERAL_STORE', 'Santoor Soap')).toBe('Bath Soaps');
  });

  it('uses the shop’s existing category when its name matches', () => {
    const res = inferCategory(
      'Urea 45kg',
      null,
      [{ id: 'c1', name: 'Chemical Fertilizers' }],
      'AGRI',
    );
    expect(res).toEqual({ categoryId: 'c1', categoryName: 'Chemical Fertilizers' });
  });
});
