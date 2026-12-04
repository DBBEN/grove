const SEED_ACCOUNTS = [
  ['1000', 'Cash on Hand', 'asset'],
  ['1010', 'Bank Account', 'asset'],
  ['1020', 'E-Wallet (GCash/Maya)', 'asset'],
  ['1100', 'Receivables', 'asset'],
  ['2000', 'Credit Card', 'liability'],
  ['2100', 'Loans Payable', 'liability'],
  ['3000', 'Opening Balances', 'equity'],
  ['4000', 'Salary', 'income'],
  ['4100', 'Project / Freelance Income', 'income'],
  ['4900', 'Other Income', 'income'],
  ['5000', 'Food & Dining', 'expense'],
  ['5100', 'Transport', 'expense'],
  ['5200', 'Bills & Utilities', 'expense'],
  ['5300', 'Parts & Electronics', 'expense'],
  ['5400', 'Software & Subscriptions', 'expense'],
  ['5500', 'Tools & Equipment', 'expense'],
  ['5600', 'Health', 'expense'],
  ['5700', 'Entertainment', 'expense'],
  ['5800', 'Housing & Rent', 'expense'],
  ['5900', 'Miscellaneous', 'expense'],
];
/** Seed a sensible chart of accounts on first run. */
export function seedAccounts(db) {
  const { n } = db.prepare('SELECT COUNT(*) AS n FROM accounts').get();
  if (n === 0) {
    const ins = db.prepare('INSERT INTO accounts (code, name, type, is_system) VALUES (?, ?, ?, 1)');
    for (const a of SEED_ACCOUNTS) ins.run(...a);
  }
}
