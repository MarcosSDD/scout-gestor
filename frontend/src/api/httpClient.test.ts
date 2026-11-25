import { httpClient } from "./httpClient";

describe("httpClient", () => {
  it("uses api v1 base URL by default", () => {
    expect(httpClient.defaults.baseURL).toBe("/api/v1");
  });

  it("sets the accept header and lets Axios select content type from the body", () => {
    expect(httpClient.defaults.timeout).toBe(15000);
    expect(httpClient.defaults.headers.Accept).toBe("application/json");
    expect(httpClient.defaults.headers["Content-Type"]).toBeUndefined();
  });
});
