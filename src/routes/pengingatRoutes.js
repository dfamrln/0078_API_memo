const router = require('express').Router();
const { requireAuth } = require('../middleware/auth');
const pengingat = require('../controllers/pengingatController');

router.use(requireAuth);
router.get('/', pengingat.list);
router.post('/', pengingat.create);
router.put('/:id', pengingat.update);
router.delete('/:id', pengingat.remove);

module.exports = router;
