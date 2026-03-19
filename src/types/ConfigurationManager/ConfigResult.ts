/**
 * Result type for configuration operations
 */
export interface ConfigResult<T> {
  success: boolean;
  data?: T;
  error?: string;
}
