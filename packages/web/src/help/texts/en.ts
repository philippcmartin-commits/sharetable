export default import.meta.glob<string>('../topics/*.md', { query: '?raw', import: 'default', eager: true });
