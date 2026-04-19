const SEAT_LABELS = {
  "1A": "1",
  "1B": "2",
  "1C": "3",
  "2A": "4",
  "2B": "5",
  "2C": "6",
  "3A": "7",
  "3B": "8",
  "3C": "9",
  "4A": "10",
  "4B": "11",
  "4C": "12",
  "5A": "13",
  "5B": "14",
  "5C": "15",
  "6A": "16",
  "6B": "17",
  "6C": "18",
  "7A": "19",
  "7B": "20",
  "7C": "21",
  "8A": "22",
  "8B": "23",
  "8C": "24",
};

export function toVisualSeatLabel(label) {
  return SEAT_LABELS[label] || label;
}

export function seatSortValue(seatNumber) {
  const match = seatNumber.match(/^(\d+)([A-Z])$/);
  if (!match) return 999;
  return (Number(match[1]) * 10) + match[2].charCodeAt(0);
}
