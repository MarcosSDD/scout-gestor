import { toApiError } from "../../../api/errors";

export async function personaRequest<T>(request: () => Promise<T>) {
  try {
    return await request();
  } catch (error) {
    throw toApiError(error);
  }
}
