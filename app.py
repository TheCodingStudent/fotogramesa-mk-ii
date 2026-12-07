import os
import cv2
import time
import json
import serial
import shutil
import subprocess
from flask import Flask, render_template, request, jsonify, Response

app = Flask(__name__)

# DATOS PARA ACTUALIZAR BACKEND CON EL FRONTEND
original_info = {
    'x': 0, 'y': 0,
    'target_x': 0, 'target_y': 0,
    'photo': False
}

# VARIABLES PARA EL CONTROL DE FLUJO DE LA FOTOGRAMESA
flight_info = original_info.copy()
run_flight = False
arduino = None
images = 0

# CARGAR VARIABLES GLOBALES PARA COMPARTIR ENTRE JAVASCRIPT Y PYTHON
with open('static/config.json', 'r') as f:
    config = json.load(f)

# DIRECCION DE MEMORIA PARA EL PREVIEW DE LA IMAGEN Y LAS IMAGENES DE LA USB
photo_path = os.path.join('static', 'images')
try: os.remove(os.path.join(photo_path, 'ultima.jpg'))
except FileNotFoundError: pass

usb_path = '/media/Fotogramesa/ARACELY'


def take_photo() -> None:
    """
    Esta función se encarga de tomar la foto correspondiente. En el caso
    de utilizarse en raspberry, se utiliza subprocess para tomar la foto
    realizando un comando de rpicam.
    """
    global images

    # image_path = os.path.join(photo_path, 'ultima.jpg')
    # image_usb_path = os.path.join(usb_path, f'{images:04}.png')
    # subprocess.run(["rpicam-still", "-t", "1", "-o", image_path])
    # shutil.copy(image_path, image_usb_path)

    cam = cv2.VideoCapture(0)
    ret, frame = cam.read()
    if ret:
        filename = os.path.join(photo_path, 'ultima.jpg')
        cv2.imwrite(filename, frame)
    cam.release()

    images += 1


def cm_to_rev(axis: str, distance: float) -> float:
    """
    Convierte distancias de centímetros a revoluciones para los
    motores a pasos. Es necesario para obtener el tiempo de movimiento
    y mandar el mensaje serialmente a Arduino para mover los ejes.

    El axis es utilizado para diferenciar la distancia que recorre cada
    eje. El eje z al ser vertical recorre una distancia diferente utilizando
    las mismas vueltas que el eje X o Y.
    """
    return distance / config[f'{axis}_cm_per_rev']


@app.route('/')
def index():
    """
    Página principal del sitio web.

    Renderiza la plantilla 'index.html', que sirve como punto de entrada
    para acceder a las distintas secciones del proyecto o sistema.
    """
    return render_template('index.html')


@app.route('/presentation')
def presentation():
    return render_template('presentation.html')


@app.route('/iloveu3000')
def iloveu3000():
    return render_template('thanks.html')


@app.route('/topography')
def topography():
    """
    Página de topografía del proyecto.

    Renderiza la plantilla 'topography.html', donde se presenta una
    carta a la topografía.
    """
    return render_template('topography.html')


@app.route('/partners')
def partners():
    """
    Página de colaboradores o socios del proyecto.

    Renderiza la plantilla 'partners.html', dedicada a mostrar el
    reconocimiento y agradecimiento a las personas que contribuyeron
    al desarrollo del sistema o investigación.
    """
    return render_template('partners.html')


@app.route('/instructions')
def instructions():
    """
    Página de instrucciones de uso del sistema.

    Renderiza la plantilla 'instructions.html', la cual contiene los pasos,
    precauciones y recomendaciones necesarias para operar la máquina o
    prototipo de fotogrametría correctamente.
    """
    return render_template('instructions.html')


@app.route('/darlenne')
def darlenne():
    """
    Página de instrucciones de uso del sistema.

    Renderiza la plantilla 'darlenne.html', la cual contiene los pasos,
    precauciones y recomendaciones necesarias para operar la máquina o
    prototipo de fotogrametría correctamente.
    """
    return render_template('darlenne.html')


@app.route('/run', methods=['POST'])
def run():
    """
    Ejecuta el recorrido fotogramétrico según los puntos recibidos.

    Esta ruta recibe mediante POST un conjunto de coordenadas (puntos) que 
    representan el trayecto que debe seguir el sistema. El servidor envía 
    comandos al Arduino para mover los ejes X, Y y Z, simulando el vuelo del 
    dron o el desplazamiento del cabezal del prototipo.

    Variables globales:
        flight_pos (dict): Contiene la posición actual en los ejes X e Y.
        run_flight (bool): Controla si el recorrido está activo o detenido.

    Flujo general:
        1. Establece conexión serial con Arduino.
        2. Define la función `move()` para simular los desplazamientos.
        3. Ejecuta los movimientos eje por eje según la secuencia de puntos.
        4. Si la ejecución finaliza correctamente, retorna la posición al origen.
        5. Devuelve una respuesta JSON indicando el estado de la operación.
    """
    global flight_info, run_flight, arduino

    # OBTENEMOS LOS PUNTOS CALCULADOS EN EL BACKEND
    run_flight = True
    data = request.get_json()
    points = data.get('points', [])

    # REALIZAMOS LA CONEXION. SE CONSIDERARON ESTOS PUERTOS PARA CONECTARSE A WINDOWS
    # O A LA RASPBERRY, DE SER NECESARIO SE AGREGAN MAS A LA LISTA PARA MAYOR CONVENIENCIA
    for port in config['ports']:
        try:
            arduino = serial.Serial(port=port, baudrate=config['baudrate'], timeout=config['timeout'])
            break
        except Exception as e: pass
    else: arduino = None

    # # SI NO SE CONECTO EL ARDUINO ENTONCES MOSTRAMOS UNA INDICACION
    # if arduino is None:
    #     return jsonify({"status": "offline", "message": "Sin conexión"}), 500
    
    # # ESPERAMOS UN TIEMPO PARA ASEGURAR LA CONEXION Y LIMPIAMOS LA CONSOLA PARA LOS MENSAJES
    # time.sleep(timeout)
    # arduino.reset_input_buffer()

    def move(
        axis: str, x0: float, y0: float,
        x1: float, y1: float, z: float=config['z_base'],
        photo: bool=False
    ) -> None:
        """
        Simula o ejecuta el movimiento de un eje específico.

        Parámetros:
            axis (str): Eje a mover ('x', 'y' o 'z').
            x0, y0 (float): Posición inicial.
            x1, y1 (float): Posición destino.
            z (float): Altura del eje Z, por defecto z_base cm.
            travel: Añade el punto a la lista de recorrido.
            wait: Indica si se realiza el tiempo de espera para tomar fotos.

        Esta función calcula las revoluciones necesarias según la diferencia
        entre posiciones y simula el avance del eje, actualizando la variable
        global flight_pos para reflejar el progreso en tiempo real.
        """
        global flight_info, run_flight

        # SI EL EJE ESCOGIDO NO TIENE DESPLAZAMIENTO ENTONCES NO SE EJECUTA
        dx = (x1 - x0) * (axis == 'x')
        dy = (y1 - y0) * (axis == 'y')
        dz = (z - config['z_base']) * (axis == 'z')
        if (revs := cm_to_rev(axis, dx + dy + dz)) == 0: return

        # message_sent = f"{axis} {revs}\n"
        # arduino.write(message_sent.encode("utf-8"))
        flight_info = {'x': x0, 'y': y0, 'target_x': x1, 'target_y': y1, 'photo': False}
        time.sleep(config['flight_speed'] * abs(revs))
        if not photo: return

        time.sleep(config['photo_delay'])
        take_photo()
        flight_info = {'x': x1, 'y': y1, 'target_x': x1, 'target_y': y1, 'photo': True}
        time.sleep(config['photo_delay'])


    # SE REALIZA EL VUELO PUNTO POR PUNTO, SE ASEGURA QUE SOLO SE MUEVA UN EJE A LA VEZ
    # EN CASO DE RECIBIR ALGUN ERROR ENTONCES SE ACTUALIZA LA INTERFAZ INDICANDO QUE HUBO
    # UNA DESCONEXION, SI NO AL TERMINAR SE ACTUALIZA EL INDICADOR.
    try:
        x, y, z = 0, 0, data.get('z')
        move('z', 0, 0, 0, 0, z)

        x0, y0 = points[0]
        move('x', 0, 0, x0, 0)
        move('y', x0, 0, x0, y0, photo=True)
        x, y = x0, y0

        for x0, y0 in points[1:]:
            if not run_flight: break
            move('x', x, y, x0, y0, photo=True)
            move('y', x, y, x0, y0, photo=True)
            x, y = x0, y0
        
        if run_flight:
            move('x', x0, y0, 0, y0)
            move('y', 0, y0, 0, 0)
            move('z', 0, 0, 0, 0)
            flight_info = original_info.copy()

            # arduino.close()

        if run_flight: return jsonify({"status": "online", "message": "Vuelo finalizado con éxito"})
        else: return jsonify({"status": "offline", "message": ""})
    
    except Exception as e:
        return jsonify({"status": "warning", "message": "Desconectado"})


@app.route('/progress')
def progress_stream():
    """
    Envía actualizaciones en tiempo real de la posición del sistema.

    Crea un flujo de eventos (Server-Sent Events) que transmite continuamente
    las coordenadas actuales (flight_pos) al cliente, para mostrar el
    progreso del recorrido en la interfaz web.

    Devuelve:
        Response: Flujo de texto con formato JSON y tipo MIME 
        'text/event-stream'.
    """
    def event_stream():
        last_info = original_info.copy()
        while True:
            global flight_info
            if flight_info != last_info:
                yield f'data: {json.dumps(flight_info)}\n\n'
                last_info = flight_info
                time.sleep(0.1)

    return Response(event_stream(), mimetype='text/event-stream')


@app.route('/cancel', methods=['POST'])
def cancel() -> None:
    """
    Detiene el recorrido fotogramétrico en curso.

    Restablece la posición actual a (0, 0) y cambia el estado de run_flight 
    a False, interrumpiendo el bucle de ejecución. 
    No devuelve contenido, únicamente el código HTTP 204 (No Content).
    """
    global flight_info, run_flight

    flight_info = original_info.copy()
    run_flight = False

    if arduino: arduino.write('return'.encode("utf-8"))

    time.sleep(0.2)
    return '', 204


if __name__ == '__main__':
    app.run(host='0.0.0.0', port=5000)