const router = require('express').Router();
const { requireAuth } = require('../middleware/auth');
const label = require('../controllers/labelController');

router.use(requireAuth);
router.get('/', label.list);
router.post('/', label.create);
router.put('/:id', label.update);
router.delete('/:id', label.remove);

module.exports = router;
