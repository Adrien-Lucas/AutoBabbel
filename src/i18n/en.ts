/** English texts, by the French text they translate. Each file covers a part of the app. */
const parts = import.meta.glob<Record<string, string>>('./en/*.ts', { eager: true, import: 'default' });

export default Object.assign({}, ...Object.values(parts)) as Record<string, string>;
