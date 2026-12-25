// Spanish, family friendly, drawable nouns: the players speak Spanish even though the UI is in English.
export default `gato perro casa árbol sol luna estrella nube lluvia nieve rayo arcoíris montaña volcán isla playa
río puente camino ciudad castillo iglesia escuela hospital granja tienda faro molino pozo tienda_de_campaña
pez tiburón ballena delfín pulpo cangrejo tortuga rana serpiente cocodrilo dragón dinosaurio león tigre oso
elefante jirafa cebra mono caballo vaca cerdo oveja cabra gallina pollo pato búho loro pingüino conejo ratón
ardilla zorro lobo ciervo camello canguro murciélago araña abeja mariposa hormiga caracol gusano mariquita
manzana plátano naranja pera uva fresa sandía piña limón cereza melocotón zanahoria tomate patata cebolla
lechuga maíz seta pan queso huevo pizza hamburguesa helado pastel galleta caramelo chocolate sopa leche
taza vaso plato cuchara tenedor cuchillo sartén olla botella nevera horno mesa silla sofá cama almohada
lámpara espejo reloj puerta ventana escalera chimenea bañera ducha inodoro cepillo jabón toalla escoba
libro lápiz tijeras regla mochila cuaderno carta sobre llave candado martillo clavo sierra destornillador pala
paraguas gafas sombrero gorra corona zapato bota calcetín camisa pantalón vestido falda abrigo bufanda guante
anillo collar corbata cinturón bolso maleta cartera moneda
coche autobús camión tren avión helicóptero barco submarino cohete bicicleta moto tractor ambulancia globo
pelota guitarra piano tambor flauta violín trompeta micrófono teléfono televisor radio cámara ordenador robot
cometa muñeca peonza dado ajedrez columpio tobogán portería raqueta patines
ojo nariz boca oreja mano pie diente lengua corazón hueso bigote
rey reina bruja fantasma payaso pirata sirena astronauta bombero médico cocinero muñeco_de_nieve
flor rosa girasol hoja cactus palmera fuego vela bombilla imán ancla bandera regalo trofeo campana`
  .split(/\s+/).map((w) => w.replaceAll('_', ' '));
