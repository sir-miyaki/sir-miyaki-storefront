// What the GR-data and GR-contact server actions answer the form with.
// Pure and client-safe.
export interface HelpFormState {
  errors: Partial<Record<string, string>>;
  sent?: boolean;
}
