"""Generate the silhouettes in the sample input files."""
from pathlib import Path
import numpy as np
from PIL import Image


def save(name, ink):
    path = Path(__file__).with_name(name+'.png')
    Image.fromarray(~ink).save(path)


y,x = (np.mgrid[0:120,0:120] - 59.5)/54
r = np.hypot(x,y)
angle = np.arctan2(y,x)
moon = (r < 1) & (np.hypot(x-.50,y) > .94)
sun = (r < .878+.122*np.cos(12*angle)) & (r > .382)
save('moon', moon)
save('sun', sun)
sun[57:63] = False
save('gap', sun)
