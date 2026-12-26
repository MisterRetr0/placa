# Laboratorios

Ficha de cada laboratorio: qué se juega, qué se ve, qué se oye y qué se mide.

## Física

### Péndulos que pintan y tocan

- **Jugar:** cantidad, ángulo inicial, umbral, tinte, gravedad, fricción y escala musical.
- **Ver:** cada péndulo da una oscilación más que su vecino por ciclo, y de ahí salen serpientes y espirales. Al cruzar el umbral cambia de color. Un disco gira una vuelta por ciclo y registra el ángulo de todos: el dibujo es la partitura.
- **Oír:** cada cruce es una nota; el más largo es el más grave.
- **Medir:** energía, notas y avance del ciclo.
- **Cuidados:** solo se tiñe el centro de cada lenteja, con entrada suave y como mucho una vez cada 0.4 s. Donde se cruzan muchas lentejas, el escenario frena los cambios de luz para que no destelle: ahí se ven sobre un velo tenue y con el tinte más suave. Suenan hasta 28 notas por segundo; el contador cuenta todos los cruces. La gravedad se imanta a la Luna, Marte, la Tierra y Júpiter.

### Atlas del caos

- **Jugar:** elegir un punto del mapa, número de gemelos, diferencia inicial y aumento.
- **Ver:** cada píxel es un péndulo doble completo simulado en la GPU, y su posición son sus dos ángulos iniciales. Lo liso es orden y lo granulado es caos. Al tocar un punto, ese péndulo se suelta al lado con sus gemelos.
- **Oír:** una voz por gemelo: unísono mientras siguen juntos, disonancia al separarse.
- **Medir:** cuánto creció la separación inicial.
- **Cuidados:** el mapa entero se calcula en cada cuadro, sin repartirlo. Todos los péndulos salen a la vez y en reposo, así que con el tiempo el caos se vuelve grano parejo: «Soltar todos» empieza de nuevo. Un aumento vuelve a calcular la ventana desde el arranque y se pone al día en cámara rápida, hasta 20 s con WebGPU y 6 s en el procesador. La luz sigue a cada péndulo con 0.16 s de retraso y los gemelos son tenues, más en las placas claras: así ninguna zona grande destella más de tres veces por segundo. Lo único teñido es el péndulo elegido, en el mapa y al lado. Pasados unos segundos, un píxel caótico no predice a su péndulo de verdad: cualquier redondeo lo cambia. Lo que sí es cierto es dónde hay orden, dónde hay caos y cómo se reparten. La diferencia inicial va en la varilla de arriba, con los gemelos a los dos lados del elegido. Sin WebGPU, o con `?backend=cpu`, el mapa se calcula en el procesador con muchos menos péndulos.
- **Inspiración:** [Double Pendulums are Chaoticn't](https://www.youtube.com/watch?v=dtjb2OhEQcU), de 2swap. Código, imagen y sonido propios.

### Carro diferencial

- **Jugar:** velocidad de cada rueda, gravedad, suelo, relieve, masa y posición del centro de masa.
- **Ver:** un contorno tenue sigue la cinemática ideal y el carro sólido sigue la física. Las ruedas se tiñen al resbalar.
- **Oír:** un motor por rueda y el chirrido del deslizamiento.
- **Medir:** giro ideal y real, reparto del peso, si resbala o se volcó.
- **Cuidados:** el tinte de cada rueda entra y sale en rampa, con histéresis y como mucho tres veces por segundo. Con las ruedas a tope el suelo pasa muy deprisa, y el escenario suaviza sus cambios de luz. Si el contorno se aleja más de 5 m, vuelve a salir desde el carro; si el carro pasa 6 s volcado, se reinicia con los mismos mandos (con un centro de masa muy alto puede volver a volcar). Las ruedas y el suelo se tocan en un punto: una loma puede asomar entre ellos y un golpe fuerte hunde una esquina del chasis hasta unos 0.22 m por un momento, sobre todo con la gravedad de Júpiter y 50 kg.

### Cuerpos y choques

- **Jugar:** lanzar cuerpos tocando la placa; material, forma, tamaño y centro de masa descentrado.
- **Ver:** esferas, cajas, cilindros y vértebras con su núcleo visible.
- **Oír:** el golpe depende de la masa y del material.
- **Medir:** energía cinética y número de golpes.
- **Cuidados:** la lluvia deja caer un cuerpo cada 1.3 s y se puede apagar; «Lanzar» hace con el teclado lo que un toque en la placa. Hay un tope de cuerpos (30 en bajo, 45 en medio, 80 en alto, 150 en ultra): al pasarlo se va el más viejo. El núcleo está en el centro de masa, que con «Descentre» se corre hacia un lado. Solo se tiñe un cuerpo a la vez, el de un golpe fuerte, en rampa y con el limitador compartido. Las formas son piezas simples unidas (el arco de la vértebra solo se dibuja), la masa descentrada es un peso puntual, los rebotes los resuelve un motor de impulsos y la resistencia a rodar es inventada para que las esferas paren. Los materiales son valores típicos.

### Cimática

- **Jugar:** frecuencia, fuerza, grosor y punto de apoyo. El apoyo también se mueve tocando la placa, y un botón vuelve a esparcir la arena.
- **Ver:** miles de granos, un millón en ultra, que huyen de lo que vibra y se quedan en las líneas quietas. Lo único teñido es el apoyo: más, cuanto más fuerte empuja.
- **Oír:** el mismo tono que mueve la placa.
- **Medir:** modo dominante (medias ondas a lo ancho y a lo largo) y orden de la arena: 0 % repartida al azar, 100 % toda donde la placa no se mueve.
- **Cuidados:** la placa se ondula despacio, una vez cada 2.6 s y con el hundimiento exagerado, como bajo una luz estroboscópica; a su ritmo real sería un parpadeo. Las figuras tienen la simetría correcta, pero los hercios no son los de una placa de borde libre. La fuerza es la del punto que más vibra, así que un mal apoyo cambia la figura y no la debilita. Los granos no chocan ni se amontonan. Por debajo de 1 g no despega ninguno. Con WebGPU la arena se calcula en la gráfica; sin él, o con `?backend=cpu`, en el procesador con menos granos.

## Cuántica, desde cero

Una partícula cuántica no se describe con una posición, sino con una onda. La altura de esa onda dice dónde es probable encontrarla. Con esa idea basta para empezar.

- **Doble rendija:** la onda pasa por las dos aberturas y se cruza consigo misma. Cada partícula llega como un punto, pero muchas juntas dibujan franjas.
- **Espiar:** si se registra por cuál abertura pasó, las franjas desaparecen, aunque nadie toque la partícula.
- **Túnel:** ante un muro más alto que su energía, una pelota rebota siempre. La onda se filtra un poco, y a veces la partícula aparece al otro lado.
- **Cristal:** una red de átomos dispersa la onda en direcciones precisas. Con rayos X, así se descubre la forma de las moléculas.

Mandos: escenario, momento, altura del muro, separación y partículas por disparo. Cada llegada suena según dónde cayó.

## Agentes que aprenden

### Caminar

Criaturas de masas y resortes cuyos músculos obedecen a una red neuronal. Nadie les muestra cómo: las que más avanzan dejan descendencia. Con 24 criaturas de cuatro patas, el avance en 8 segundos pasó de 1.3 a 7.9 metros en 25 generaciones. Se puede cambiar la gravedad a mitad de camino y ver la readaptación.

### Manejar

Carros con siete rayos como única vista y una red que decide la velocidad de cada rueda. La prueba importante es cambiarles la pista: si aprendieron a manejar, y no a repetir, siguen dando vueltas.

### Comunicarse

Uno ve un objeto y emite un sonido; el otro adivina cuál era. Sin diccionario, el acuerdo aparece solo. Con ruido, o con menos sonidos que ideas, se ve hasta dónde puede llegar un lenguaje.

## Neurociencia

### Red que dispara

Neuronas que se cargan y disparan al llegar al umbral. Cada disparo es un destello suave y una nota que viaja por sus conexiones. Ver [NEURO.md](NEURO.md).

### Sincronía

Cientos de luciérnagas con ritmo propio. Al subir el acoplamiento, de golpe se ponen de acuerdo.

## Ideas en espera

Ondas de agua, fluidos, telas, órbitas, espuma, ferrofluido, crecimiento de cristales, reacción-difusión, bandadas y brazos robóticos. Se proponen como issue con esta misma ficha.
