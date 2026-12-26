import express from 'express';
import StockTransaction from '../../Database_Schema/trading/StockTransaction.js';
import validateRequest from '../../utils/validation/validateRequest.js';
import { executePaperOrder } from '../../src/modules/paper/paperTrading.js';
import { getMarketGateway } from '../../src/modules/market/index.js';
import { isAuthenticated, isAdmin, isOwnerOrAdmin, canAccess } from '../../middleware/auth.js';
import { logger } from "../../src/lib/logger.js";

const stockTransactionRoute = express.Router();

// CRUD operations on /stock-transactions/:transactionId
stockTransactionRoute.route('/stock-transactions/:transactionId')
  // GET a stock transaction by ID
  .get(isAuthenticated, async (req, res) => {
    const transactionId = req.params.transactionId;
    logger.debug('in /stock-transactions/:transactionId Route (GET) stock transaction with ID: ' + JSON.stringify(transactionId));
    try {
      let transaction = await StockTransaction.findById(transactionId);
      if (!transaction) {
        return res.status(404).send(`No stock transaction with ID: ${transactionId} exists in the database.`);
      }
      
      // Check if user is authorized to access this transaction
      if (req.user.accountData.priviledge !== 'admin' && transaction.userId.toString() !== req.user._id.toString()) {
        return res.status(403).json({ message: 'Forbidden: You can only access your own transactions' });
      }
      
      return res.status(200).json(transaction);
    } catch (err) {
      return res.status(500).send(`Unexpected error occurred when looking for stock transaction with ID: ${transactionId} in database`);
    }
  })

  // PUT: update a stock transaction with a given ID
  // Admin-only: editing a past trade would put cash and holdings out of sync.
  .put(isAdmin, validateRequest(StockTransaction.schema), async (req, res) => {
    const { stockSymbol, type, quantity, price, userId } = req.body;
    const transactionId = req.params.transactionId;

    if (!stockSymbol || !type || quantity === undefined || price === undefined || !userId) {
      return res.status(400).send("Stock symbol, type, quantity, price, and userId are required");
    }
    
    // Check if user is authorized to update this transaction
    if (req.user.accountData.priviledge !== 'admin' && userId !== req.user._id.toString()) {
      return res.status(403).json({ message: 'Forbidden: You can only update your own transactions' });
    }

    try {
      const existing = await StockTransaction.findById(transactionId).select("userId");
      if (!existing) {
        return res.status(404).send(`Cannot find stock transaction with ID: ${transactionId}`);
      }
      if (!canAccess(req.user, existing.userId)) {
        return res.status(403).json({ message: 'Forbidden: You can only update your own transactions' });
      }
      const updatedTransaction = await StockTransaction.findByIdAndUpdate(
        transactionId,
        { stockSymbol, type, quantity, price, userId },
        { new: true }
      );

      if (!updatedTransaction) {
        return res.status(404).send(`Cannot find stock transaction with ID: ${transactionId}`);
      }

      logger.debug("Stock transaction updated: ", updatedTransaction);
      return res.status(200).json({ message: 'Stock transaction updated successfully', updatedTransaction });
    } catch (error) {
      return res.status(500).send(`Unexpected error occurred when updating stock transaction with ID: ${transactionId} in database`);
    }
  })

  // DELETE a stock transaction by ID
  .delete(isAuthenticated, async (req, res) => {
    const transactionId = req.params.transactionId;
    logger.debug('In /stock-transactions/:transactionId Route (DELETE) stock transaction with ID: ' + transactionId);

    try {
      // First check if the transaction exists and belongs to the user
      const transaction = await StockTransaction.findById(transactionId);
      if (!transaction) {
        return res.status(404).send(`No stock transaction with ID: ${transactionId} exists in the database.`);
      }
      
      // Check if user is authorized to delete this transaction
      if (req.user.accountData.priviledge !== 'admin' && transaction.userId.toString() !== req.user._id.toString()) {
        return res.status(403).json({ message: 'Forbidden: You can only delete your own transactions' });
      }
      
      await StockTransaction.findByIdAndDelete(transactionId);
      logger.debug('Stock transaction deleted: ', transaction);
      return res.status(204).send('Stock transaction deleted successfully');
    } catch (error) {
      return res.status(500).send(`Unexpected error occurred when deleting stock transaction with ID: ${transactionId} in database`);
    }
  });

// CRUD operations on /stock-transactions, all stock transactions in database
stockTransactionRoute.route('/stock-transactions')
  // GET all stock transactions
  .get(isAdmin, async (req, res) => {
    logger.debug("in /stock-transactions route (GET) all stock transactions");
    try {
      const transactions = await StockTransaction.find();
      return res.status(200).json(transactions);
    } catch (error) {
      return res.status(500).send("Internal server error: ");
    }
  })

  // POST a new stock transaction
  .post(isAuthenticated, validateRequest(StockTransaction.schema), async (req, res) => {
    logger.debug('in /stock-transactions Route (POST) new stock transaction to database')
    const { stockSymbol, type, quantity, price, userId } = req.body;
    logger.debug(req.body);

    if (!stockSymbol || !type || quantity === undefined || price === undefined || !userId) {
      return res.status(400).send("Stock symbol, type, quantity, price, and userId are required");
    }
    
    // Check if user is authorized to create a transaction for this userId
    if (req.user.accountData.priviledge !== 'admin' && userId !== req.user._id.toString()) {
      return res.status(403).json({ message: 'Forbidden: You can only create transactions for yourself' });
    }

    try {
      // The fill price comes from the server's market data, not the request.
      const { transaction } = await executePaperOrder({
        userId,
        symbol: stockSymbol,
        side: type,
        quantity: Number(quantity),
        gateway: getMarketGateway(),
        // Manual simulator trades only need the basic checks (cash, holdings).
        limits: { maxOrderValue: Infinity, maxPositionPct: 1, maxOrdersPerBatch: 1 },
        fallbackPrice: price,
      });
      return res.status(201).json(transaction);
    } catch (error) {
      if (error.code === "ORDER_REJECTED") {
        return res.status(400).send(error.reasons.join("; "));
      }
      return res.status(500).send("Unexpected error occurred when saving stock transaction");
    }
  })

// CRUD operations on /stock-transactions/u/:userId, separated user's data
stockTransactionRoute.route('/stock-transactions/u/:userId')
  // GET all stock transactions for a specific userId
  .get(isOwnerOrAdmin, async (req, res) => {
    const userId = req.params.userId;
    logger.debug('in /stock-transactions/u/:userId Route (GET) stock transactions with userId:' + JSON.stringify(userId));
    try {
      let transactions = await StockTransaction.find({ "userId": userId }).sort({ date: -1, _id: -1 });
      // Return empty array instead of 404 if no transactions found
      if (!transactions.length) {
        return res.status(200).json([]);
      }
      return res.status(200).json(transactions);
    } catch (err) {
      return res.status(500).send(`Unexpected error occurred when looking for stock transactions with userId: ${userId} in database`);
    }
  })

  // DELETE all stock transactions for a specific userId
  .delete(isOwnerOrAdmin, async (req, res) => {
    const userId = req.params.userId;
    if (!userId) {
      return res.status(400).send("Missing userId in request parameters");
    }
    logger.debug('In /stock-transactions/u/:userId Route (DELETE) for stock transactions with userId: ' + userId);
    try {
      let transactions = await StockTransaction.deleteMany({ "userId": userId });
      if (!transactions.deletedCount) {
        return res.status(404).send(`No stock transactions with userId: ${userId} existed in database`);
      }
      return res.status(200).send(`All stock transactions with userId: ${userId} deleted successfully`);
    } catch (err) {
      return res.status(500).send(`Unexpected error occurred when deleting stock transactions with userId: ${userId} from database`);
    }
  });

export default stockTransactionRoute;
