# Soundtrack MIDI collections

## Final Fantasy VII

These MIDI files are included at the project owner's request from the supplied **Final Fantasy 7 - OST.zip** archive.

The archive's `info.txt` credits:

- Original composer: Nobuo Uematsu
- MIDI sequencers: Various Authors
- Archive creator: Mirsoft
- Formats: General MIDI (GM), AWE, XG, and YGM

Source supplied for this project: [Google Drive archive](https://drive.google.com/file/d/1c0LBayaP6aTV9Bz5RHIRJomymLBHOEZK/view), linked in [this soundtrack discussion](https://www.reddit.com/r/FinalFantasyVII/comments/a1b9t1/ive_found_the_original_midi_soundtrack_files_of/).

`index.json` preserves the original filenames, titles, disc numbers, and variants. The numbered `.mid` files preserve the archive's MIDI bytes. The collection contains 385 MIDI files. The Pages build includes the 384 with playable notes and omits `YGM - Bonus - Ygm079.mid`, which contains none.

Attribution does not change ownership of the music or imply a new license. The original demo **First light** is generated separately by `scripts/demo.mjs`.

## The Legend of Zelda: Ocarina of Time

171 MIDI files from Zelda Dungeon's [Ocarina of Time Midis page](https://www.zeldadungeon.net/wiki/Ocarina_of_Time_Midis), using its [complete MIDI pack](https://www.zeldadungeon.net/Zelda05/Midis/Ocarina-of-Time-Midis.zip). The complete pack includes alternate arrangements, remixes, and eight more files than the page's 163-row track listing. All 171 files contain playable notes.

Files named `oot-000.mid` through `oot-170.mid` preserve the original MIDI bytes, including any embedded sequencer credits. The index records the collection, original filenames, source URLs, and titles; displayed titles use the page listing when available, with filename-derived titles for remaining files. The app separates arrangements and remixes for browsing.

The original music and MIDI arrangements belong to their respective creators; Zelda Dungeon is credited as the collection source. Inclusion at the project owner's request does not imply a new license. No recordings or sound banks are included.

Regenerate this collection with `python3 scripts/import-oot.py data/ocarina-of-time-midis.zip`. The optional `data/ocarina-of-time-listing.json` provides page titles; without it the importer derives titles from filenames. Both archive importers preserve the other collection.
