const router = require('express').Router();
const { requireAuth } = require('../middleware/auth');
const template = require('../controllers/templateController');

router.use(requireAuth);
router.get('/', template.list);
router.post('/', template.create);
router.get('/:id', template.detail);
router.put('/:id', template.update);
router.delete('/:id', template.remove);

module.exports = router;
