# Rebuilding encounter motion

The game loads finished GLBs. The baker uses Node, the existing skeletons and the original clips. It makes no network calls.

Run from the repository root with a separate source checkout. Use the unprocessed source revision below. Rebaking processed files would accumulate skin changes and lose the finger poses used to find a grip.

```powershell
git worktree add --detach ../motion-source 1b522f6dc0bab7dd3008a973574ba02cb5126ad1
$ids = git diff --name-only 5c48f10c 1b522f6d -- 'assets/monsters/tripo/*.glb' |
  ForEach-Object { [IO.Path]::GetFileNameWithoutExtension($_) }
node tools/monsters/finish-motion.mjs ../motion-source/assets/monsters/tripo $ids
node --test tests/encounter-motion.test.mjs tests/tripo-posture.test.mjs tests/tripo-facing.test.mjs tests/encounter-cast.test.mjs
```

For a single model, replace `$ids` on the Node command line with its ID, e.g. `dawn_hrymgar`. Each run writes the selected models and updates the roster, field guide and dawn manifest. Review the resulting diff together. The input layout checks are specific to this set of 146 GLBs.

## Motion and attachments

- `stance.mjs` solves the limbs and distributes the torso turn from the hips to the head. Lengths use standing height, angles use degrees and phase runs from 0 to 1. Movement clips publish stride in body heights. Contact is the phase at which the strike reaches the player.
- `finish-motion.mjs` recovers the grip from the source hand poses, fits weapons through falls, repairs skin weights and samples the skinned vertices to set the vertical position. Keep intentional jumps and flight clear of the floor.
- `src/core/weapon-grip.js` shares the shaft offsets between the game and the bestiary. Offsets use metres at a reference height of 1.8 m. They apply only to models marked `fittedGrip`.
- Preview the updated clips in `monsters.html`. Check full cycles from the front and side, including late recovery and the resting fall. Verify the contact point against the warning and damage in a live fight as well.
