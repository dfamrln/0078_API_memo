const router = require('express').Router();
const { requireAuth } = require('../middleware/auth');
const pin = require('../controllers/pinController');

router.use(requireAuth);
router.post('/', pin.simpan);
router.post('/verify', pin.verify);
router.post('/reset', pin.reset);

module.exports = router;
