import { defineEventHandler } from 'h3'
import { summarizeLibrary } from '../games/meme-shared/library'
import { getLibrary } from '../games/meme-shared/libraryStore'

/** Library counts and categories for the meme games' lobby filter. */
export default defineEventHandler(() => summarizeLibrary(getLibrary()))
