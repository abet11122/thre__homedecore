/** An error with an HTTP status, turned into a JSON response by handle(). */
export class ApiError extends Error {
  constructor(
    public status: number,
    message: string
  ) {
    super(message);
  }
}
