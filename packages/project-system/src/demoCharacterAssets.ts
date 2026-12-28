/**
 * Demo character assets (Phase 03): a procedurally drawn 4x2 sprite sheet
 * (48x64 frames, transparent background: idle x2, walk x4, talk, interact)
 * and a 64x64 portrait, embedded as data URLs exactly like user imports,
 * so the starter project works in the editor and the Phaser runtime with
 * zero external files.
 */
export const DEMO_SPRITE_WIDTH = 192;
export const DEMO_SPRITE_HEIGHT = 128;
export const DEMO_SPRITE_FRAME_WIDTH = 48;
export const DEMO_SPRITE_FRAME_HEIGHT = 64;
export const DEMO_SPRITE_NAME = 'mira-sheet.png';
export const DEMO_SPRITE_DATA_URL: string =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAMAAAACACAYAAABdhGZrAAADr0lEQVR42u3dwVHbYBDFcXWRI4wPHHKgANxFjhzSQRqgFQqiASqh' +
  'ASUKY0Zjy8Iyxtr99vdm9iIPyX+/954tOxnTdURERERERPSh7c/b3ilQkwEa2C4xzr8of/YA4cfPAPz4GYAff7EFLsXewg7yUzBA' +
  '+PEzAD9+BrzP28vz5Hz2mAApQBMBOsY4Nwpcl79MgPDjL2XA3ebmY8asU9cFSAGaCNBnnHPXFbgmvwApcGl+txCeQb0CuAfF7z0A' +
  'A/ArQH4DhmvnsguQAqQP0O76ju9pe38wu8fmft751+BPH6A5zfFHYWyxwK3kJ0WA9tW/dv2S6QIr4/mn588eIPz4GXDmOH/85QKE' +
  'H39bC/zTzdOf/pQRIPxpA/Tj969+f5awj/mP/VnOv2H+7AHCj58B+PEzAD9+BvyfJezjHQRIAZoIEH78DFg4c89mzl8Bmg8Q/pr8' +
  'DMCvAAx4HwFSgGYCtPSr+LIXAL8A4cfPAPz4GeAWDn+Ze7iRzuXefzN2TXkPECc/KQOEH78F8OO3AH78hRe4BHsLO8hP0QDhx88A' +
  '/Pgr30Jk1qU+OlQAKqVI32JBdNVAPz5sDl4BhmtOkcoUYGqcIikA0bGARA6OAgiQAhQoQAp2BfCpzneFXAHwn8yqAAKkAAogQAqg' +
  'AAJU8AOHFgtA1HwBiIiIiIiIiIiIkmr4Gjv8+JvkX/p9jscGP/6M/AzArwAMwK8ADMBfjf9S8GstgR8/A/DjZwB+/BdY4O3leXI+' +
  'eyyKAfjz8U9NuAXmJoMB+OPyKwB+BYhWgLvNzceMwaauRzQAfx7+MAU4BfTY9QgG4M/Jv+pvifQMhH9t/pAFcA+N/1r8CoBfARQA' +
  'vwIEKMBw7dzDj2BAa/xP2/uDae38wxVgvMScAXM/jx//qfyrFmBOcwt0CYQ/B3+oAvSvXb9koh06/nz8CoBfAbIWIJoZ+PPxKwB+' +
  'BYj0JvjUX20f9eUYfy7+VQpw7C89FX7tBfDjZwB+/AzAn51/lVs4BuBXgL1ZAj9eIooB+HPyKwB+BchagLX+JQ9/O/yriAH4FYAB' +
  '+BXgawsMk9kA/OvzhyrA0u9yjGYA/nz8CoBfARQAvwJ4D4C/IP+qb4YHfQU8wgL48TMAP34G4MfPAPz4rwu/5hL48TMAP/6vLpD1' +
  '/3UIEP5v+Vy3I6qix4fNwSvAcE1hqEwBpkYBSAEUgBSgjQKcsycpgAIE4cQfSAogQCULkGURAcKvAAKEXwHyHbYCKIACKIACVC0A' +
  'EdEi/QVUlJag/YfLsgAAAABJRU5ErkJggg==';

export const DEMO_PORTRAIT_WIDTH = 64;
export const DEMO_PORTRAIT_HEIGHT = 64;
export const DEMO_PORTRAIT_NAME = 'mira-portrait.png';
export const DEMO_PORTRAIT_DATA_URL: string =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAYAAACqaXHeAAABd0lEQVR42u3asU3DQBjF8TcDCxhRUKRISWMmigQDuGIDBojEECyR' +
  'DTKDaxYIsqVIiXNn39n32fd994rXIAfl/yMmUWw8vb9dSh4IQAACEIAABCDAZqt3z/YBusi5Uw2wJHwtCOQeLg0BTfESCNAWnxoB' +
  'GuMJkBCBrwACEIAABJAC+Dsd+y0J9T1eFcDYQo4zDRCKpBZg7KU9FWniFCgeoPhToNvrS3U3X6jvOAIQgAA2/wmefz77FftByCRA' +
  '+3142FwA1+/KFuA6aYDsvxaPAZiaSoDrUn0KvJ2qS2O3T7yp9/1CQ33Hq7s2OAyKnXT8KleHXX/ZmHDJ+NUuj+d23m9yg0SO8avf' +
  'IdL+fmUTvhnAcP37/eBnRQG4RgALAFXz8bBQANdj1QC4nnwxAGPxKZY1gHS8FAI0xUsgQFt8aghojU+FAM3xKRCgPX4pAizEL0GA' +
  'lfi5ELAULgKgLT4WARbjYxBgNT4UAZbjQyBQQvwYAkqJ9yH8AwAB86/myZTYAAAAAElFTkSuQmCC';
