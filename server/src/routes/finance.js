import { Router } from 'express';
import * as F from '../services/finance.js';
import { id } from './params.js';

const router = Router();

router.get('/summary', (req, res) => res.json(F.financeSummary(req.query.month)));
router.get('/accounts', (req, res) => res.json(F.listAccounts({ includeArchived: req.query.all === '1', type: req.query.type })));
router.post('/accounts', (req, res) => res.status(201).json(F.createAccount(req.body)));
router.patch('/accounts/:id', (req, res) => res.json(F.updateAccount(id(req), req.body)));
router.get('/entries', (req, res) => res.json(F.listEntries({ ...req.query, include_voided: req.query.include_voided === '1' })));
router.post('/entries', (req, res) => res.status(201).json(F.postEntry(req.body, 'ui')));
router.get('/entries/:id', (req, res) => res.json(F.getEntry(id(req))));
router.patch('/entries/:id', (req, res) => res.json(F.updateEntry(id(req), req.body)));
router.post('/entries/:id/void', (req, res) => res.json(F.voidEntry(id(req), req.body?.voided !== false)));
router.delete('/entries/:id', (req, res) => res.json(F.deleteEntry(id(req))));
router.get('/ledger/:id', (req, res) => res.json(F.ledger(id(req), { from: req.query.from, to: req.query.to })));
router.get('/reports/trial-balance', (req, res) => res.json(F.trialBalance({ asOf: req.query.as_of })));
router.get('/reports/income-statement', (req, res) => {
  const r = F.monthRange();
  res.json(F.incomeStatement({ from: req.query.from ?? r.from, to: req.query.to ?? r.to }));
});
router.get('/reports/balance-sheet', (req, res) => res.json(F.balanceSheet({ asOf: req.query.as_of })));
router.get('/reports/spending', (req, res) => {
  const r = F.monthRange();
  res.json(F.spendingByCategory({ from: req.query.from ?? r.from, to: req.query.to ?? r.to }));
});
router.get('/reports/trend', (req, res) => res.json(F.monthlyTrend(req.query.months)));
router.get('/budgets', (req, res) => res.json(F.budgetStatus(req.query.month)));
router.put('/budgets/:id', (req, res) => res.json(F.setBudget(id(req), req.body?.amount)));

export default router;
