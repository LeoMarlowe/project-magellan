// The scenery and roadside models (assets/nature/field-props): one small
// file each, named for the asset in it (Pine_Alpine is
// nature/pine-alpine.glb), its mesh at its ground origin, facing +z.
export const FIELD_TAG = 'field-1'; // their revision, in the URLs the game fetches them by
export const fieldPropPath = (folder, name) => `assets/nature/field-props/${folder}/${name.toLowerCase().replaceAll('_', '-')}.glb`;
