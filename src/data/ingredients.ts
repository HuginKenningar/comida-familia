import type { Ingredient, Place, Unit } from '../lib/types';

// id | nombre | unidad | lugar | producto | subcategoría | palabras | marcas | g por pieza | nombre de pieza
// Lugar: N nevera, C congelador, D despensa. Marcas: M carne, F pescado, A huevo/lácteo/miel, S básico.
const TABLE = `
pollo-pechuga|Pechuga de pollo|g|N|2787|38|pechuga pollo|M
pollo-contramuslo|Contramuslos de pollo|g|N|2789|38|contramuslo pollo|M
pollo-entero|Pollo entero|g|N|2781|38|pollo entero|M
pavo|Filetes de pavo|g|N|2794|38|filete pavo|M
carne-picada|Carne picada mixta|g|N|2869|44|carne picada vacuno cerdo|M
burger-vacuno|Hamburguesas de vacuno|g|N|2873|44|burger vacuno|M|90
cerdo-lomo|Filetes de lomo de cerdo|g|N|2849|37|filete lomo cerdo|M
costillas|Costillas de cerdo|g|N|2811|37|costilla cerdo|M
ternera-guiso|Ternera para guisar|g|N|2807|40|vacuno guisar|M
carrillada|Carrillada de cerdo|g|N|2810|37|carrillada cerdo|M
chorizo|Chorizo oreado|g|N|6048|43|chorizo|M
taquitos-jamon|Taquitos de jamón|g|N|59071|50|taquito jamon|M
jamon-cocido|Jamón cocido|g|N|59256|48|jamon cocido|M
bacon|Bacon en cintas|g|N|16252|52|bacon|M
merluza|Medallones de merluza|g|C|26761|149|merluza|F
salmon|Lomos de salmón|g|C|24511|149|salmon|F
bacalao|Lomo de bacalao|g|C|62050|149|bacalao|F
gambas|Gambas peladas|g|C|24181|150|gamba pelada|F
sepia|Sepia troceada|g|C|24274|149|sepia|F
calamar|Calamar troceado|g|C|24242|149|calamar|F
marisco-paella|Preparado de paella|g|C|62048|150|preparado paella|F
mejillones|Mejillones frescos|g|N|85144|32|mejillon vivo|F
dorada|Dorada limpia|g|N|87300|31|dorada|F
salmon-ahumado|Salmón ahumado|g|N|53444|36|salmon ahumado|F
atun|Atún en lata|g|D|18092|122|atun aceite girasol|F|60|lata
cebolla|Cebolla|g|D|69089|29|cebolla||150
cebolla-roja|Cebolla roja|g|D|69162|29|cebolla roja||120
ajo|Ajo|g|D|69297|29|ajo morado||5|diente
tomate|Tomate|g|N|69975|29|tomate pera||110
cherry|Tomates cherry|g|N|69990|29|tomate cherry
pimiento-rojo|Pimiento rojo|g|N|69310|29|pimiento rojo||200
pimiento-verde|Pimiento verde|g|N|69320|29|pimiento verde||100
calabacin|Calabacín|g|N|69338|29|calabacin||320
berenjena|Berenjena|g|N|69326|29|berenjena||350
zanahoria|Zanahoria|g|N|69669|29|zanahoria||80
patata|Patata|g|D|69166|29|patata||200
batata|Batata|g|D|69239|29|batata||350
calabaza|Calabaza a trozos|g|N|3527|29|calabaza
brocoli|Brócoli|g|N|69580|29|brocoli
coliflor|Coliflor|g|N|69220|29|coliflor
espinacas|Espinacas|g|N|69730|29|espinaca
judias-verdes|Judías verdes|g|C|61283|145|judia verde
champinones|Champiñones laminados|g|N|69519|29|champinon
setas|Setas|g|N|69653|29|seta
puerro|Puerro|g|N|68408|29|puerro||180
pepino|Pepino|g|N|69584|29|pepino||190
lechuga|Lechuga romana|ud|N|69122|28|lechuga
canonigos|Canónigos|g|N|69719|28|canonigos
aguacate|Aguacate|g|N|3830|27|aguacate||230
limon|Limón|g|N|3210|27|limon||190
manzana|Manzana|g|N|3028|27|manzana||200
jengibre|Jengibre|g|N|69289|29|jengibre
guisantes|Guisantes|g|C|61200|145|guisante
alcachofas|Alcachofa baby|g|C|61205|145|alcachofa
wok-verduras|Wok de verduras|g|C|11617|145|wok verduras
ensaladilla|Verduras para ensaladilla|g|C|61101|145|ensaladilla
edamame|Edamame|g|C|70740|145|edamame
maiz|Maíz dulce|g|D|16712|127|maiz dulce
piquillo|Pimientos del piquillo|g|D|16005|127|pimiento piquillo
aceitunas-negras|Aceitunas negras|g|D|52734|135|aceituna negra
arroz-redondo|Arroz redondo|g|D|5044|118|arroz redondo
arroz-largo|Arroz largo|g|D|5063|118|arroz largo
arroz-basmati|Arroz basmati|g|D|5002|118|arroz basmati
cuscus|Cuscús|g|D|9395|118|cous
quinoa|Quinoa|g|D|9430|118|quinoa
espaguetis|Espaguetis|g|D|6331|120|spaghetti
macarrones|Macarrones|g|D|6326|120|macarron
fideos|Fideos gruesos|g|D|6261|120|fideo grueso
noodles|Noodles|g|D|24528|120|noodles
lasana|Placas de lasaña|g|D|6856|120|lasana
gnocchi|Gnocchi|g|N|6175|120|gnocchi
garbanzos|Garbanzos cocidos|g|D|26029|121|garbanzo cocido
lentejas-cocidas|Lentejas cocidas|g|D|26030|121|lenteja cocida
lentejas|Lenteja pardina|g|D|5330|121|lenteja pardina
alubias-blancas|Alubias blancas cocidas|g|D|26019|121|alubia cocida blanca
alubias-rojas|Alubias rojas cocidas|g|D|26000|121|alubia cocida roja
soja-texturizada|Soja texturizada|g|D|13926|121|soja texturizada
tofu|Tofu firme|g|N|51097|142|tofu
seitan|Seitán|g|N|19974|140|seitan
burger-vegetal|Burgers vegetales|g|N|15269|140|burger vegetal||80
hummus|Hummus|g|N|80858|142|hummus
huevo|Huevo|ud|N|31505|77|huevo|A
leche|Leche entera|ml|D|10380|72|leche entera|A
nata|Nata para cocinar|ml|N|10161|75|nata cocinar|A
mantequilla|Mantequilla|g|N|20722|75|mantequilla|A
queso-rallado|Queso rallado|g|N|23621|56|queso rallado|A
grana|Grana padano rallado|g|N|51146|56|grana padano|A
mozzarella|Mozzarella fresca|g|N|51050|53|mozzarella|A
feta|Queso feta|g|N|51197|53|feta|A
queso-crema|Queso de untar|g|N|51203|53|queso untar|A
queso-cabra|Rulo de cabra|g|N|50021|53|queso cabra|A
yogur|Yogur natural|g|N|22313|104|yogur natural|A|125
tortillas-trigo|Tortillas de trigo|g|D|80859|60|tortilla trigo||36
pan-pita|Pan de pita|g|D|14378|60|pita||60
pan-burger|Pan de hamburguesa|g|D|13803|60|pan burger||75
barra-pan|Barra de pan|g|D|83202.1|59|barra pan||250
pan-rallado|Pan rallado|g|D|82219|62|pan rallado
picatostes|Picatostes|g|D|82788|64|picatoste
harina|Harina de trigo|g|D|29100|69|harina trigo
hojaldre|Masa de hojaldre|g|N|63451|69|masa hojaldre||260|lámina
masa-empanada|Masa de empanada|g|N|18756|69|masa empanada||300|lámina
masa-pizza|Masa de pizza|g|N|13985|138|masa pizza||280|base
tomate-triturado|Tomate triturado|g|D|16044|126|tomate triturado
tomate-frito|Tomate frito|g|D|17108|117|tomate frito
caldo-verduras|Caldo de verduras|ml|D|18480|129|caldo verdura
caldo-pescado|Caldo de pescado|ml|D|22081|129|caldo pescado|F
pesto|Pesto|g|D|35438|117|pesto|A
teriyaki|Salsa teriyaki|ml|D|17362|117|teriyaki
barbacoa|Salsa barbacoa|g|D|17346|117|barbacoa
vino-blanco|Vino blanco|ml|D|66127|170|vino blanco
vino-tinto|Vino tinto|ml|D|66211|169|vino tinto
mayonesa|Mayonesa|ml|N|52728|116|mayonesa|A
nueces|Nueces|g|D|34024|133|nuez natural
aceite|Aceite de oliva|ml|D|4240|112|aceite oliva|S
sal|Sal|g|D|19731|112|sal fina|S
pimienta|Pimienta negra|g|D|34171|115|pimienta negra|S
vinagre|Vinagre|ml|D|4940|112|vinagre|S
pimenton|Pimentón dulce|g|D|60573|115|pimenton dulce|S
comino|Comino|g|D|34120|115|comino|S
curry|Curry en polvo|g|D|34125|115|curry|S
oregano|Orégano|g|D|5598|115|oregano|S
tomillo|Tomillo|g|D|5547|115|tomillo|S
laurel|Laurel|g|D|47994|115|laurel|S
perejil|Perejil|g|D|5599|115|perejil|S
nuez-moscada|Nuez moscada|g|D|34173|115|nuez moscada|S
colorante|Colorante para arroz|g|D|34182|115|colorante|S
cayena|Cayena|g|D|21552|115|cayena|S
mostaza|Mostaza|g|N|23410|116|mostaza|S
miel|Miel|g|D|15430|90|miel|AS
salsa-soja|Salsa de soja|ml|D|17360|117|salsa soja|S
sesamo|Sésamo tostado|g|D|34964|133|sesamo tostado|S
azucar|Azúcar|g|D|19897|89|azucar blanco|S
`;

const PLACES: Record<string, Place> = { N: 'nevera', C: 'congelador', D: 'despensa' };

export const INGREDIENTS: Ingredient[] = TABLE.trim().split('\n').map((row) => {
  const [id, name, unit, place, product, category, terms, flags = '', piece, pieceName] = row.split('|');
  return {
    id, name, unit: unit as Unit, place: PLACES[place], product, category: Number(category), terms,
    ...(flags.includes('M') && { meat: true }),
    ...(flags.includes('F') && { fish: true }),
    ...(flags.includes('A') && { animal: true }),
    ...(flags.includes('S') && { staple: true }),
    ...(piece && { piece: Number(piece) }),
    ...(pieceName && { pieceName }),
  };
});
