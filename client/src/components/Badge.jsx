export default function Badge({ value }) {
  return <span className={`badge ${value.toLowerCase().replace(' ', '-')}`}>{value}</span>;
}
