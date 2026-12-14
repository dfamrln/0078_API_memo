const router = require('express').Router();
const { requireAuth } = require('../middleware/auth');
const catatan = require('../controllers/catatanController');

router.use(requireAuth);
router.get('/', catatan.list);
router.post('/', catatan.create);
router.get('/:id', catatan.detail);
router.put('/:id', catatan.update);
router.patch('/:id/status', catatan.updateStatus);
router.delete('/:id', catatan.remove);

module.exports = router;
