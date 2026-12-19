const router = require('express').Router();
const { requireAuth } = require('../middleware/auth');
const checklist = require('../controllers/checklistController');

router.get('/catatan/:id/checklist', requireAuth, checklist.list);
router.post('/catatan/:id/checklist', requireAuth, checklist.create);
router.put('/checklist/:id', requireAuth, checklist.update);
router.delete('/checklist/:id', requireAuth, checklist.remove);

module.exports = router;
