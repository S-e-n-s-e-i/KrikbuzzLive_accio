// The demo match. Teams and players are invented.
//   bat    batting skill from 0 to 1
//   bowls  'pace' or 'spin', only for players who bowl
//   left   bats left-handed
// Each team is listed in batting order. Names must be unique across both teams,
// because balls refer to players by name.

export const demoMatch = {
  id: 'demo',
  title: 'Malabar Monsoon v Deccan Comets',
  oversPerInnings: 20,
  teams: [
    {
      name: 'Malabar Monsoon',
      shortName: 'MAL',
      players: [
        { name: 'Adithyan Varma', bat: 0.85 },
        { name: 'Nikhil Kurup', bat: 0.75, left: true },
        { name: 'Joel Tharakan', bat: 0.9 },
        { name: 'Sameer Koya', bat: 0.8 },
        { name: 'Vishak Pillai', bat: 0.7, keeper: true },
        { name: 'Rohan Chacko', bat: 0.65, bowls: 'pace' },
        { name: 'Arjun Nambiar', bat: 0.5, bowls: 'spin', left: true },
        { name: 'Faiz Rahman', bat: 0.35, bowls: 'pace' },
        { name: 'Kiran Das', bat: 0.25, bowls: 'spin' },
        { name: 'Basil Mathew', bat: 0.15, bowls: 'pace' },
        { name: 'Tobin Jose', bat: 0.1, bowls: 'pace' },
      ],
    },
    {
      name: 'Deccan Comets',
      shortName: 'DEC',
      players: [
        { name: 'Pranav Deshmukh', bat: 0.8, left: true },
        { name: 'Imran Qureshi', bat: 0.85 },
        { name: 'Tejas Kulkarni', bat: 0.85 },
        { name: 'Harsh Reddy', bat: 0.75, keeper: true },
        { name: 'Yash Gaikwad', bat: 0.75, left: true },
        { name: 'Dev Solanki', bat: 0.6, bowls: 'spin' },
        { name: 'Manish Goud', bat: 0.5, bowls: 'pace' },
        { name: 'Zubin Irani', bat: 0.35, bowls: 'spin' },
        { name: 'Lokesh Naik', bat: 0.25, bowls: 'pace' },
        { name: 'Omkar Shinde', bat: 0.15, bowls: 'pace' },
        { name: 'Ravi Teja Boda', bat: 0.1, bowls: 'spin' },
      ],
    },
  ],
};
