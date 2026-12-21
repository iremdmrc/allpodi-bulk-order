const ApiError = require("../utils/ApiError");
const asyncHandler = require("../utils/asyncHandler");
const sendSuccess = require("../utils/sendSuccess");
const { uploadArtwork } = require("../services/artworkService");
const { logArtworkUploadFailure } = require("../utils/safeLog");

// POST /api/v1/uploads/artwork
exports.uploadArtwork = asyncHandler(async (req, res) => {
  if (!req.file) throw ApiError.badRequest("No file was received.");
  let artwork;
  try {
    artwork = await uploadArtwork(req.file);
  } catch (err) {
    // Client errors (ApiError) are already meaningful; log only unexpected ones.
    if (!(err instanceof ApiError)) logArtworkUploadFailure(err);
    throw err;
  }
  sendSuccess(res, { artwork }, 201);
});
