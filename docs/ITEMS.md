# Items, and what they are for

A plan, built as far as the order below says. The tables further down were worked out by a script that
checks that everything can be had, and that everything has a use.

## The rules

- **Selling is not a use.** Everything becomes something, works on something,
  goes on the bike, matters to somebody, or is fun to fiddle with.
- **Leftovers lead somewhere.** Fish bones make a hook. Coffee grounds raise worms.
- **Size changes what a thing is for,** not only how much there is of it. A
  minnow is bait. A catfish has bones worth a knife handle, if it fits in a bag.
- **Few actions, many things.** Beyond what the tools do now there are three:
  heat, keep, and hang on the bike. Twine, wire and glue put things together.
- **Recipes only tell.** Anything can be made by a rider who has never read how.
- **Outline, don't tell.** Green shows that something will happen, never what.
  Finding out is the player's.

## The engine

Built. The seat is 12 by 5 squares, for a bedroll, a wool blanket rolled up to fit,
or a tool roll, and under it is the engine, 12 by 5, open to anything metal.

The tool roll lies open on the seat, with 12 by 5 squares inside for tools and
nothing else. Packed in a bag it still works, in a window of its own.

- Cooking goes by the clock, not by miles, so it can be done while stopped
  somewhere. Most things take under a minute.
- It is hottest in the middle, between the cylinders. The ends only keep warm.
- The picture shows how done a thing is, and 15 seconds past done it is burnt.
- Metal and foil can go on it, and nothing else. A shut can bursts.
- Steam means it is cooking, a gleam that it is ready, and smoke to look now.
- A bar on it fills while it cooks. Once done it is green, and red eats into that
  until it is burnt. Smoke off the bike says so with the bags shut.
- It goes on cooking with the bags open, even when the road waits. Jars do not:
  they go by the day.
- Too much water or vinegar never stops a recipe: what is over is left over.

## Water

Built. Free from a hose round the side of the produce stand and the bait shop. It
is padlocked until the rider buys something there, and stays open after. It runs
like the pump, but in on top of whatever is in a thing already: flour, tea leaves
or beans. Never into the tank.

There is a tap out back of every shack too, never locked, whether or not anybody
is home.

## Odd shapes

Things take up the squares their pictures do, so an egg goes beside the neck of a
jug. `pnpm item-art` works that out from the finished pictures and writes it to
`src/inventory/shapes.ts`, so new items get it without being told.

## Keeping

What is left in a jar changes as the days go by, riding, stopped or asleep. Salt
and vinegar pickle, water and apple turn to cider, cider turns to vinegar. Fresh
fish and meat go off unless they are salted, pickled or cooked.

## Roadkill and junk

- A knife on a carcass gives its parts, and leaves the meat for the buzzards.
  Dropping the carcass in something with room keeps the meat as well.
- Leather, a shiny hubcap and a candle all come of putting a thing in enough of
  the right stuff: strong tea and salt, sand, tallow. That much of it is used up.
- What holds two things together has to be on the rider: a threaded needle, twine
  or a dab of glue. Each takes one use: there are 20 in a ball of twine, which gets
  smaller, and 5 in a threaded needle, which is a needle again after. Only the thing itself says so, when it is missing.
- There are three hooks on the bike, one thing to each. What hangs there can be
  seen swinging, and a rattle or a chime sounds when the road shakes it.
- Double-clicking anything that makes a noise plays it.
- A skunk puts prices up while it is carried, except where they want it.

## Eating

Not the rider, for now: what food does for them waits until there has been more
play. The codgers do the eating. They are short of a kind of thing, never of one
thing: cold, dark, hungry, tired, bored, bland, fidgety or shabby. Each has many
answers, some better than others, so a cold codger is glad of a blanket, a fur cap
or anything hot off the engine. New items should answer at least one. Coffee leaves them wired, cider asleep and
meat that has turned sick, which is what those paintings are for.

## The notebook

Slim, 2 by 4, and in a jacket pocket from the start. Scraps are found in houses,
sold at the junk shop and given by codgers. They are always right, and plain
enough to follow without looking anything up: every step in order, how much of
each, and what an odd name means. There is plenty to learn already. The person
who wrote it shows in a joke at the end. Making something nobody told you about writes a page
in the rider's own hand.

## New places

- **Roadkill** on the shoulder. Built. Circling buzzards show it from far off by
  day, and go up when somebody comes. Small, common and quick to stop at.
- **A fishing hole** where the road runs by the water. What you put on the line
  decides what bites.
- **A taxidermist.** Built. Buys pelts, bones and skins, sells glass eyes. Everyone on
  the wall is looking at you.

## Day and night

For later. With a bedroll to sleep on until morning or dark, some things can be
had only at their own hour, and the reason should always be the thing's own:
nightcrawlers come up after dark, catfish bite at night, roadkill is freshest at
dawn, before the buzzards. Codgers sleep. Nothing needed for a first go at
something should wait on an hour, since a bedroll takes a while to come by.

## In what order

1. **The engine and the pantry.** Built. Engine, keeping, hungry codgers, the notebook, and
   everything edible that needs nothing new to live in. It rescues most of what
   has no use today.
2. **Roadkill and junk.** Built. Roadkill, the taxidermist, pelts, bones, hubcaps, and
   things hung on the bike. The catfish rig waits for the fishing hole.
3. **The fishing hole.** Pole, bait and four sizes of fish.
4. **Porches and haints.** Music, quilts, bottle trees and dowsing rods. Not in
   the tables yet. Some of the lore, bottle trees among it, comes from Black
   Southern tradition, so it gets read up on first.

## Recipes

| Makes              | From                                            | How                |
| ------------------ | ----------------------------------------------- | ------------------ |
| Bone-handled knife | bone handle, pocket knife, glue                 | Put together       |
| Threaded needle    | needle, ball of twine                           | Put together       |
| Tanned pelt        | raw pelt, strong tea, salt                      | Leave to keep      |
| Coonskin cap       | tanned pelt, raccoon tail, threaded needle      | Put together       |
| Snakeskin hatband  | snakeskin, threaded needle                      | Put together       |
| Shiny hubcap       | rusty hubcap, sand                              | Put together       |
| Hubcap on a stick  | shiny hubcap, broom handle                      | Put together       |
| Hubcap banjo       | hubcap on a stick, copper wire                  | Put together       |
| Rust critter       | scrap of tin, spark plug, glue                  | Put together       |
| Rust critter       | spark plug, glass eye, glue                     | Put together       |
| Bone wind chime    | small bones, teaspoon, ball of twine            | Put together       |
| Catfish rig        | spark plug, bone hook, ball of twine            | Put together       |
| Catfish rig        | spark plug, fishing lure, ball of twine         | Put together       |
| Trout in foil      | trout, roll of foil                             | Put together       |
| Foil supper        | trout in foil                                   | Heat on the engine |
| Candle             | tallow, ball of twine                           | Put together       |
| Tallow             | fat                                             | Heat on the engine |
| Boiled eggs        | egg, water                                      | Heat on the engine |
| Pickles            | sliced cucumber, vinegar, salt                  | Leave to keep      |
| Pickled eggs       | boiled eggs, vinegar, salt                      | Leave to keep      |
| Chow-chow          | diced tomato, corn kernels, vinegar, salt       | Leave to keep      |
| Cider              | diced apple, water                              | Leave to keep      |
| Vinegar            | cider                                           | Leave to keep      |
| Apple butter       | diced apple, sugar                              | Heat on the engine |
| Pumpkin butter     | pumpkin goo, sugar                              | Heat on the engine |
| Roasted seeds      | pumpkin seeds, salt                             | Heat on the engine |
| Dried corn         | corn kernels                                    | Leave to keep      |
| Popcorn            | dried corn, butter                              | Heat on the engine |
| Sourdough starter  | flour, water                                    | Leave to keep      |
| Flatbread          | flour, water, salt                              | Heat on the engine |
| Bread              | sourdough starter, flour, salt                  | Heat on the engine |
| Biscuits           | flour, buttermilk, butter                       | Heat on the engine |
| Shortcake          | biscuits, whipped cream, diced apple            | Put together       |
| Salt fish          | fish fillets, salt                              | Leave to keep      |
| Jerky              | mystery meat, salt                              | Heat on the engine |
| Burgoo             | mystery meat, diced tomato, corn kernels, water | Heat on the engine |
| Hot beans          | beans                                           | Heat on the engine |
| Coffee             | coffee grounds, water                           | Heat on the engine |
| Nightcrawlers      | spent grounds, sand, water                      | Leave to keep      |
| Burst can          | can of beans                                    | Heat on the engine |
| Handmade lure      | bone hook, scrap of tin                         | Put together       |
| Jar lantern        | glass jar, copper wire                          | Put together       |

## Everything, and what it is for

### New items

|                    | Where from                           | What for                                                                         |
| ------------------ | ------------------------------------ | -------------------------------------------------------------------------------- |
| Pocket notebook    | Start                                | Holds recipe scraps, and writes down what you work out yourself                  |
| Recipe scrap       | Houses, junk shop, codgers           | Read it; goes in the notebook                                                    |
| Ball of twine      | Bait shop, garage, houses            | Makes threaded needle, bone wind chime, catfish rig, candle                      |
| Roll of foil       | Diner, houses                        | Makes trout in foil                                                              |
| Cane pole          | Bait shop                            | Fish with it at a fishing hole                                                   |
| Minnow             | Fishing hole, bait shop              | Live bait for catfish                                                            |
| Panfish            | Fishing hole                         | Makes fish fillets, small bones                                                  |
| Old catfish        | Fishing hole                         | Show it off: codgers have opinions. Makes fish fillets, big bones                |
| Cucumber           | Produce stand                        | Makes sliced cucumber                                                            |
| Egg                | Produce stand, codgers               | Makes boiled eggs                                                                |
| Jelly jar          | Produce stand, houses                | Holds a little: 250 ml                                                           |
| Gallon jug         | Junk shop, back rooms                | Holds a lot: 3.8 litres                                                          |
| Coffee can         | Diner, houses                        | Metal, so it can go on the engine; the biggest pot there is                      |
| Vinegar bottle     | Diner                                | Holds vinegar                                                                    |
| Sugar bag          | Diner, produce stand                 | Holds sugar                                                                      |
| Dead squirrel      | Roadkill                             | Makes squirrel tail, mystery meat, small bones                                   |
| Dead raccoon       | Roadkill                             | Makes raw pelt, mystery meat, fat, raccoon tail, big bones                       |
| Dead skunk         | Roadkill                             | Clears a room, and puts prices up while you carry it. Makes skunk musk, raw pelt |
| Dead rattlesnake   | Roadkill                             | Makes rattle, snakeskin, mystery meat                                            |
| Dead porcupine     | Roadkill                             | Makes quills, mystery meat                                                       |
| Shed antler        | Roadkill, back rooms                 | Hang it on the bike. Makes bone handle                                           |
| Raw pelt           | From dead raccoon; from dead skunk   | The taxidermist buys it. It smells, and gets worse. Makes tanned pelt            |
| Tanned pelt        | Made                                 | Warms a cold codger. Makes coonskin cap                                          |
| Squirrel tail      | From dead squirrel                   | Hang it on the bike                                                              |
| Raccoon tail       | From dead raccoon                    | Hang it on the bike. Makes coonskin cap                                          |
| Rattle             | From dead rattlesnake                | Shake it; hang it on the bike                                                    |
| Snakeskin          | From dead rattlesnake                | Makes snakeskin hatband                                                          |
| Quills             | From dead porcupine                  | Makes needle                                                                     |
| Small bones        | From dead squirrel; from panfish     | Makes needle, bone wind chime                                                    |
| Needle             | From small bones; from quills        | Makes threaded needle                                                            |
| Threaded needle    | Made                                 | Makes coonskin cap, snakeskin hatband                                            |
| Big bones          | From dead raccoon; from old catfish  | Makes bone handle                                                                |
| Coonskin cap       | Made                                 | Wear it; a gift codgers love                                                     |
| Snakeskin hatband  | Made                                 | The taxidermist and junk shop want it; a gift                                    |
| Bone handle        | From big bones; from shed antler     | Makes bone-handled knife                                                         |
| Bone-handled knife | Made                                 | Cuts like the pocket knife, and is worth more                                    |
| Rusty hubcap       | Wrecks, with a wrench                | Makes shiny hubcap, scrap of tin                                                 |
| Shiny hubcap       | Made                                 | Hang it on the bike, where it catches the light. Makes hubcap on a stick         |
| Broom handle       | Houses, junk shop                    | Makes hubcap on a stick                                                          |
| Hubcap on a stick  | Made                                 | Makes hubcap banjo                                                               |
| Hubcap banjo       | Made                                 | Play it; codgers play along                                                      |
| Rust critter       | Made                                 | Hang it on the bike; the junk shop wants them                                    |
| Bone wind chime    | Made                                 | Hang it on the bike or a porch, where it sounds as you move                      |
| Catfish rig        | Made                                 | Fish deep with it: only way to an old catfish                                    |
| Trout in foil      | Made                                 | Makes foil supper                                                                |
| Foil supper        | From trout in foil                   | For a cold or hungry codger                                                      |
| Burnt lump         | Anything left on the engine too long | Draws on things: a codger's moustache, a pumpkin                                 |
| Burst can          | From can of beans                    | Makes scrap of tin                                                               |
| Glass eye          | Taxidermist                          | Makes rust critter                                                               |

### New substances

|                      | Where from                                                                        | What for                                                |
| -------------------- | --------------------------------------------------------------------------------- | ------------------------------------------------------- |
| Vinegar              | Diner; from cider                                                                 | Makes pickles, pickled eggs, chow-chow                  |
| Sugar                | Diner, produce stand                                                              | Makes apple butter, pumpkin butter                      |
| Coffee grounds       | Diner                                                                             | Makes coffee                                            |
| Spent grounds        | Made                                                                              | Makes nightcrawlers                                     |
| Coffee               | Made                                                                              | Wakes a codger who can’t keep their eyes open           |
| Sliced cucumber      | From cucumber                                                                     | Makes pickles                                           |
| Boiled eggs          | Made                                                                              | Makes pickled eggs                                      |
| Pickles              | Made                                                                              | For a codger sick of bland food; keep for ever          |
| Pickled eggs         | Made                                                                              | For a codger sick of bland food, with no nose           |
| Chow-chow            | Made                                                                              | For a codger sick of bland food                         |
| Cider                | Made                                                                              | Sends a codger to sleep on the porch. Makes vinegar     |
| Apple butter         | Made                                                                              | For a codger sick of bland food                         |
| Pumpkin butter       | Made                                                                              | For a codger sick of bland food                         |
| Roasted seeds        | Made                                                                              | For a hungry codger; keep for ever                      |
| Dried corn           | From corn kernels                                                                 | Makes popcorn                                           |
| Popcorn              | Made                                                                              | For a hungry codger, who throws some at you             |
| Sourdough starter    | Made                                                                              | Feed it and it never runs out. Makes bread              |
| Flatbread            | Made                                                                              | For a hungry codger                                     |
| Bread                | Made                                                                              | For a hungry codger, who cries a little                 |
| Biscuits             | Made                                                                              | For a hungry codger. Makes shortcake                    |
| Shortcake            | Made                                                                              | For a codger sick of bland food: the best gift there is |
| Salt fish            | Made                                                                              | For a hungry codger; keeps for ever                     |
| Mystery meat         | From dead raccoon; from dead squirrel; from dead rattlesnake; from dead porcupine | Makes jerky, burgoo                                     |
| Meat that has turned | Fish or meat left too long                                                        | Bait for an old catfish; makes a codger sick            |
| Jerky                | Made                                                                              | For a hungry codger; keeps for ever                     |
| Burgoo               | Made                                                                              | For a hungry codger, best not told what is in it        |
| Hot beans            | From beans                                                                        | For a cold or hungry codger                             |
| Fat                  | From dead raccoon                                                                 | Makes tallow                                            |
| Tallow               | From fat                                                                          | Makes candle                                            |
| Nightcrawlers        | Bait shop; made                                                                   | Bait for panfish                                        |
| Skunk musk           | From dead skunk                                                                   | A drop in anything ruins it; the bait shop swears by it |

### Items in the game now

|                   | Where from                                                                | What for                                                                |
| ----------------- | ------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| Wallet            | Start, junk shop                                                          | Holds cards                                                             |
| ID card           | Start                                                                     | Show it at a door, and the codger calls you by name from then on        |
| Money clip        | Start                                                                     | Pays for things                                                         |
| Folded letter     | Start, houses, wrecks                                                     | Read it. It is addressed to somebody up the road: take it there         |
| Pocket knife      | Start, houses, wrecks, back rooms, bait shop, junk shop                   | Cuts. Makes bone-handled knife                                          |
| Lighter           | Start, houses, wrecks, bait shop, junk shop                               | Gift for a cold codger; lights a candle                                 |
| Key ring          | Start                                                                     | Holds keys                                                              |
| Motorcycle key    | Start                                                                     | Starts the bike, and the engine is the stove                            |
| House key         | Start, codgers, houses, wrecks                                            | Opens the locked room it fits, once                                     |
| Harmonica         | Houses, back rooms, junk shop                                             | Play it; codgers play along                                             |
| Can of beans      | Houses, diner                                                             | Makes open can, beans, burst can                                        |
| Open can          | From can of beans                                                         | Metal, so it can go on the engine. Makes scrap of tin                   |
| Can opener        | Houses, wrecks, diner, junk shop                                          | Opens cans                                                              |
| Pliers            | Houses, wrecks, garage, junk shop                                         | Take things apart                                                       |
| Teaspoon          | Start, houses, wrecks, diner                                              | Scoops. Makes bone wind chime                                           |
| Shot glass        | Houses, wrecks, diner, junk shop                                          | Scoops and measures 60 ml, between a teaspoon and a teacup              |
| Teacup            | Houses, wrecks, diner, junk shop                                          | A cup of tea, for a cold codger                                         |
| Flashlight        | Houses, wrecks, back rooms, bait shop, garage                             | Finds what is hidden in the dark; gift. Makes copper wire, scrap of tin |
| Battery           | Houses, wrecks, bait shop, garage                                         | Goes in the flashlight                                                  |
| Road map          | Houses, wrecks, garage, junk shop                                         | Unfold it to see what is ahead, fishing holes too                       |
| Wrench            | Houses, wrecks, garage                                                    | Gets hubcaps off wrecks                                                 |
| Canteen           | Wrecks, back rooms, bait shop, junk shop                                  | Holds water; metal, so it can go on the engine                          |
| Water bottle      | Start, houses, wrecks, diner                                              | Holds water; fills at a fishing hole                                    |
| Glass jar         | Houses, diner, produce stand, junk shop                                   | Keeps things; too fragile for a hot engine. Makes jar lantern           |
| Tin mug           | Houses, wrecks, diner, junk shop                                          | Metal, so it can go on the engine                                       |
| Gas can           | Houses, wrecks, back rooms, garage                                        | Spare gas                                                               |
| Tea tin           | Houses, back rooms, diner                                                 | Holds a little; metal                                                   |
| Salt              | Houses, diner                                                             | Holds salt                                                              |
| Flour sack        | Houses, produce stand                                                     | Holds flour                                                             |
| Sandbag           | Houses, wrecks                                                            | Holds sand                                                              |
| Glue              | Houses, garage                                                            | Holds glue                                                              |
| Cheesecloth       | Houses, back rooms, produce stand                                         | Strains                                                                 |
| Tool roll         | Wrecks, back rooms, garage                                                | On the seat or in a bag, room for tools and nothing else                |
| Wool blanket      | Houses, wrecks, back rooms, junk shop                                     | Rolled up on the seat, or a gift for a cold codger                      |
| Denim jacket      | Start                                                                     | Pockets                                                                 |
| Backpack          | Wrecks, back rooms, junk shop                                             | Room                                                                    |
| Saddlebag         | Garage                                                                    | Room, and shakes what is in it                                          |
| Gas tank          | Start                                                                     | Runs the bike, and so the stove                                         |
| Apple             | Produce stand                                                             | Makes diced apple, apple core                                           |
| Ear of corn       | Produce stand                                                             | Makes corn kernels, corn cob                                            |
| Tomato            | Produce stand                                                             | Makes diced tomato                                                      |
| Pumpkin           | Produce stand                                                             | Makes hollow pumpkin                                                    |
| Hollow pumpkin    | From pumpkin                                                              | Holds things. Makes jack-o’-lantern, pumpkin goo                        |
| Jack-o’-lantern   | From hollow pumpkin                                                       | Gift for a dark porch                                                   |
| Candle            | Houses, back rooms, junk shop; made                                       | Goes in a lantern; gift                                                 |
| Corn cob          | From ear of corn                                                          | Makes corncob pipe                                                      |
| Corncob pipe      | From corn cob                                                             | Gift                                                                    |
| Trout             | Bait shop                                                                 | Makes trout in foil, fish fillets, fish bones                           |
| Apple core        | From apple                                                                | Makes apple seeds                                                       |
| Fish bones        | From trout                                                                | Makes bone hook                                                         |
| Bone hook         | From fish bones                                                           | Makes catfish rig, handmade lure                                        |
| Scrap of tin      | Wrecks; from burst can; from rusty hubcap; from open can; from flashlight | Makes rust critter, handmade lure                                       |
| Copper wire       | Houses, wrecks, junk shop; from flashlight                                | Makes hubcap banjo, jar lantern                                         |
| Handmade lure     | Made                                                                      | The best thing for trout                                                |
| Jar lantern       | Back rooms; made                                                          | Gift for a dark porch                                                   |
| Recipe: a lure    | Codgers                                                                   | Goes in the notebook                                                    |
| Recipe: a lantern | Codgers                                                                   | Goes in the notebook                                                    |
| Recipe: butter    | Codgers                                                                   | Goes in the notebook                                                    |
| Tin star          | Codgers, back rooms                                                       | Pin it on the jacket: some codgers salute, one hides                    |
| Fishing lure      | Houses, wrecks, back rooms, bait shop                                     | Fish with it. Makes catfish rig                                         |
| Spark plug        | Houses, wrecks, garage                                                    | Makes rust critter, catfish rig                                         |
| Bedroll           | Junk shop                                                                 | Sleep till morning, or till dark                                        |

### Substances in the game now

|                  | Where from                                             | What for                                                                                                             |
| ---------------- | ------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------- |
| Water            | Fishing hole, wrecks, back rooms, bait shop, junk shop | Makes tanned pelt, boiled eggs, cider, sourdough starter, flatbread, burgoo, coffee, nightcrawlers, spent tea leaves |
| Gasoline         | Houses, wrecks, back rooms, garage, start              | Runs the bike                                                                                                        |
| Tea leaves       | Houses, back rooms, diner                              | Makes tanned pelt, spent tea leaves                                                                                  |
| Spent tea leaves | Made                                                   | Makes tanned pelt                                                                                                    |
| Salt             | Houses, diner                                          | Makes tanned pelt, pickles, pickled eggs, chow-chow, roasted seeds, flatbread, bread, salt fish, jerky               |
| Flour            | Houses, produce stand                                  | Makes sourdough starter, flatbread, bread, biscuits                                                                  |
| Sand             | Houses, wrecks                                         | Makes shiny hubcap, nightcrawlers                                                                                    |
| Glue             | Houses, garage                                         | Makes bone-handled knife, rust critter                                                                               |
| Beans            | From can of beans                                      | Makes hot beans                                                                                                      |
| Pumpkin goo      | From hollow pumpkin                                    | Makes pumpkin butter                                                                                                 |
| Pumpkin seeds    | From hollow pumpkin                                    | Makes roasted seeds                                                                                                  |
| Diced tomato     | From tomato                                            | Makes chow-chow, burgoo                                                                                              |
| Corn kernels     | From ear of corn                                       | Makes chow-chow, dried corn, burgoo                                                                                  |
| Diced apple      | From apple                                             | Makes cider, apple butter, shortcake                                                                                 |
| Apple seeds      | From apple core                                        | Plant them by a codger’s porch, and see on later visits                                                              |
| Fish fillets     | From panfish; from old catfish; from trout             | Makes salt fish                                                                                                      |
| Cream            | Diner, produce stand                                   | Makes whipped cream                                                                                                  |
| Whipped cream    | From cream                                             | Makes shortcake, butter                                                                                              |
| Buttermilk       | From whipped cream                                     | For a codger sick of bland food. Makes biscuits                                                                      |
| Butter           | From whipped cream                                     | Makes popcorn, biscuits                                                                                              |
