const express = require('express');
const rateLimit = require('express-rate-limit');
const {
  getPortalMenuHandler,
  placeOrderHandler,
  getMyOrderHandler,
  claimSeatHandler,
  releaseClaimHandler,
  listOrdersHandler,
  updateStatusHandler,
  deleteOrderHandler,
} = require('../controllers/orderController');
const { requireCrew } = require('../middleware/crewAuth');

const router = express.Router();

// Orders are open to anyone on the network, so cap how fast one device can submit.
const orderLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: Number(process.env.ORDER_RATE_LIMIT) || 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests. Please slow down.' },
});

router.get('/portal/menu', getPortalMenuHandler);
router.post('/orders', orderLimiter, placeOrderHandler);
router.get('/orders/seat/:seatId', getMyOrderHandler);
router.post('/seats/:seatId/claim', orderLimiter, claimSeatHandler);
router.delete('/seats/:seatId/claim', releaseClaimHandler);

router.get('/orders', requireCrew, listOrdersHandler);
router.patch('/orders/:id/status', requireCrew, updateStatusHandler);
router.delete('/orders/:id', requireCrew, deleteOrderHandler);

module.exports = router;
