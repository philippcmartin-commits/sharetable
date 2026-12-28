export default import.meta.glob<string>('../topics/de/*.md', { query: '?raw', import: 'default', eager: true });
