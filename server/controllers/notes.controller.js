const notesService = require('../services/notes.service');

const getNote = async (req, res, next) => {
  try {
    const note = await notesService.getNote(req.user.id, req.params.slug);
    return res.json(note);
  } catch (err) {
    next(err);
  }
};

const saveNote = async (req, res, next) => {
  try {
    const note = await notesService.saveNote(req.user.id, req.params.slug, req.body.body);
    return res.json(note);
  } catch (err) {
    next(err);
  }
};

module.exports = { getNote, saveNote };
