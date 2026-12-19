import {
  ApiRequestError,
  getMyVolunteer,
  patchMyVolunteer,
  type PatchVolunteerRequest,
  type Persona,
  type Volunteer,
} from '../api'

/** The API gives only a volunteer's id; the demo personas have the name used in the switcher. */
export const volunteerName = (personas: Persona[], volunteerId: string) =>
  personas.find((item) => item.volunteerId === volunteerId)?.displayName ?? volunteerId

/**
 * Matching changes the profile version too, so a conflict is usually not the user's doing:
 * fetch the latest version and retry once.
 */
export async function updateMyVolunteer(
  change: Omit<PatchVolunteerRequest, 'version'>,
  version: number,
): Promise<Volunteer> {
  try {
    return await patchMyVolunteer({ ...change, version })
  } catch (error) {
    if (!(error instanceof ApiRequestError) || error.status !== 409) throw error
    const latest = await getMyVolunteer()
    return patchMyVolunteer({ ...change, version: latest.version })
  }
}
