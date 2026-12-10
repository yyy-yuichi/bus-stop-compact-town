import type { ShoppingCollection } from './types';
import { applyReleaseFacilityAdditions, applyReleaseTemporaryClosures } from './facilityReleaseAdditions.ts';
import { applyFacilityAudit } from './facilityAudit.ts';
import { applyFacilityContacts } from './facilityContact.ts';
import { applyFacilityGuidance } from './facilityGuidance.ts';
import { applyFacilityPresentation } from './facilityPresentation.ts';

export const facilitySources = [
  'shopping.geojson', 'civic-facilities.geojson', 'facility-current.json', 'facility-release-additions.json',
  'facility-audit.json', 'facility-contacts.json', 'facility-guidance.json',
] as const;

export function resolveMapFacilities(inputs: unknown[]) {
  const [shopping, civic, reviews, release, audit, contacts, guidance] = inputs;
  const originals = [shopping, civic].flatMap(input => {
    const data = input as ShoppingCollection;
    if (data?.type !== 'FeatureCollection' || !Array.isArray(data.features) || !data.features.length) throw Error('Invalid facility data');
    return data.features;
  });
  const audited = applyFacilityAudit(applyReleaseFacilityAdditions(originals, reviews, release), audit);
  const guided = applyFacilityGuidance(applyFacilityContacts(applyReleaseTemporaryClosures(audited, release), contacts), guidance);
  return applyFacilityPresentation(guided, release);
}
